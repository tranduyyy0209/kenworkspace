import { NextResponse } from "next/server";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import { createOpenAI } from "@/lib/openai-client";
import { z } from "zod";
import { resolveIeltsGuestOrAuthUser } from "@/lib/resolve-ielts-guest-user";
import { supabaseServer } from "@/lib/supabase-server";
import {
  buildPlacementPrompt,
  enforcePlacementMerge,
  FLASHCARD_REGISTERS,
  parseJsonFromModel,
  type SetSnapshot,
  type SuggestPlacementResult,
} from "@/lib/flashcard-set-ai";

const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });
const MODEL = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";

const bodySchema = z.object({
  word: z.string().min(1).max(200),
  definition: z.string().max(500).optional(),
});

const responseSchema = z.object({
  action: z.enum(["existing", "create"]),
  setId: z.string().nullable(),
  setName: z.string().min(1).max(80),
  register: z.string(),
  reason: z.string().min(1).max(300),
});

async function loadSetSnapshots(userId: string): Promise<SetSnapshot[]> {
  const { data: setRows } = await supabaseServer
    .from("flashcard_sets")
    .select("id,name")
    .eq("user_id", userId)
    .order("created_at", { ascending: true });

  if (!setRows?.length) return [];

  const setIds = setRows.map((r) => r.id as string);
  const { data: cardRows } = await supabaseServer
    .from("flashcard_cards")
    .select("set_id,word")
    .eq("user_id", userId)
    .in("set_id", setIds)
    .order("created_at", { ascending: false });

  const samples = new Map<string, string[]>();
  const counts = new Map<string, number>();
  for (const id of setIds) {
    samples.set(id, []);
    counts.set(id, 0);
  }
  for (const row of cardRows ?? []) {
    const sid = row.set_id as string;
    counts.set(sid, (counts.get(sid) ?? 0) + 1);
    const arr = samples.get(sid);
    if (arr && arr.length < 8) arr.push((row.word as string).trim());
  }

  return setRows.map((r) => ({
    id: r.id as string,
    name: r.name as string,
    sampleWords: samples.get(r.id as string) ?? [],
    cardCount: counts.get(r.id as string) ?? 0,
  }));
}

/** POST — suggest which set should hold a new card. */
export async function POST(req: Request) {
  const openAiUser = await requireOpenAiUser(req);
  if (openAiUser instanceof NextResponse) return openAiUser;
  const user = await resolveIeltsGuestOrAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json(
      { error: "Suggestions unavailable (missing API key)" },
      { status: 503 },
    );
  }

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const word = body.word.trim();
  const sets = await loadSetSnapshots(user.id);

  try {
    const resp = await openai.chat.completions.create({
      model: MODEL,
      messages: [{ role: "user", content: buildPlacementPrompt(word, body.definition, sets) }],
      temperature: 0.35,
      max_tokens: 400,
    });

    const raw = resp.choices[0]?.message?.content?.trim() ?? "{}";
    const parsed = responseSchema.parse(parseJsonFromModel(raw));

    const register = FLASHCARD_REGISTERS.includes(
      parsed.register as (typeof FLASHCARD_REGISTERS)[number],
    )
      ? (parsed.register as SuggestPlacementResult["register"])
      : "other";

    let setId = parsed.setId;
    let setName = parsed.setName.trim();
    let action = parsed.action;

    if (action === "existing" && setId) {
      const match = sets.find((s) => s.id === setId);
      if (!match) {
        const byName = sets.find(
          (s) => s.name.toLowerCase() === setName.toLowerCase(),
        );
        if (byName) {
          setId = byName.id;
          setName = byName.name;
        } else {
          action = "create";
          setId = null;
        }
      } else {
        setName = match.name;
      }
    } else if (action === "existing") {
      const byName = sets.find(
        (s) => s.name.toLowerCase() === setName.toLowerCase(),
      );
      if (byName) setId = byName.id;
      else {
        action = "create";
        setId = null;
      }
    }

    ({ action, setId, setName } = enforcePlacementMerge(action, setId, setName, sets));

    const result: SuggestPlacementResult = {
      action,
      setId,
      setName,
      register,
      reason: parsed.reason.trim(),
    };

    return NextResponse.json(result);
  } catch (e) {
    console.error("[flashcards/suggest-placement]", e);
    return NextResponse.json({ error: "Suggestion failed" }, { status: 500 });
  }
}
