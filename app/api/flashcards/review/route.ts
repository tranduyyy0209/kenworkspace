import { NextResponse } from "next/server";
import { createOpenAI } from "@/lib/openai-client";
import { z } from "zod";
import { getAuthUser } from "@/lib/get-auth-user";
import { openAiAccessDeniedResponse, userHasOpenAiAccess } from "@/lib/openai-feature-access";
import { supabaseServer } from "@/lib/supabase-server";
import {
  FLASHCARD_REVIEW_POS,
  htmlToPlain,
  type FlashcardReviewSuggestion,
} from "@/lib/flashcard-review";

export const runtime = "nodejs";
export const maxDuration = 60;

const MODEL = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";
const BATCH = 40;

const bodySchema = z.object({ setId: z.string().max(100).optional() });

const suggestionSchema = z.object({
  cardId: z.string(),
  action: z.enum(["fix", "delete"]),
  word: z.string().max(120).optional().nullable(),
  partOfSpeech: z.string().max(20).optional().nullable(),
  definition: z.string().max(600).optional().nullable(),
  example: z.string().max(400).optional().nullable(),
  reason: z.string().max(300),
});
const responseSchema = z.object({ suggestions: z.array(suggestionSchema) });

type CardRow = {
  id: string;
  word: string;
  part_of_speech: string | null;
  definition: string | null;
  example: string | null;
};

const SYSTEM = `You review a Vietnamese learner's English vocabulary flashcards (target: IELTS band 6.5–7; words come from news and IELTS reading). Return only valid JSON.`;

function buildPrompt(cards: { id: string; word: string; pos: string; definition: string; example: string }[]) {
  return `Review these flashcards. Be conservative: only report REAL problems. Omit every card that is fine.

Cards (JSON):
${JSON.stringify(cards)}

Card format: "word" is the headword with a part-of-speech tag, e.g. "favoured (adj.)", "be involved in (v.)", "get rid of (phr.)". "definition" is "headword: Vietnamese meaning - English explanation". "example" is one sentence.

Report action "fix" when:
- The headword form does not match the meaning or tag (e.g. "favour (adj.)" whose meaning is "favoured"; "shave (n.)" defined as a verb). Participle adjectives KEEP their -ed/-ing form.
- The headword has stray text ("comprehensive adj", "ceasefire ( N) between A and B") or wrong capitalisation.
- A pattern word should show its usual frame ("involve in" → "be involved in", "advise to" → "advise sb to do sth").
- The Vietnamese meaning is wrong, vague or misleading, or does not match the English explanation.
- The example uses a different sense, or does not contain the word.
- The partOfSpeech is wrong.
For "fix", include ONLY the fields that change: word (keep the "(tag)" style), partOfSpeech (one of ${FLASHCARD_REVIEW_POS.join(", ")}), definition (keep the "headword: Vietnamese - English" format), example (one natural B2 sentence using the word in this sense).

Report action "delete" when:
- The word is basic (A1–A2) and a B2 learner certainly knows it (e.g. "role", "budget", "metal", "eager").
- The word is very niche or rarely useful for IELTS or everyday English (e.g. "flightless", "reincarnation").
- The card is an exact duplicate of another card (delete the weaker one).
Do NOT suggest deleting useful B2–C1 words, collocations or IELTS phrases.

Style preferences are never problems. "reason": one short sentence in Vietnamese.

Return ONLY: {"suggestions":[{"cardId":string,"action":"fix"|"delete","word"?:string,"partOfSpeech"?:string,"definition"?:string,"example"?:string,"reason":string}]}`;
}

/** POST — AI review of the user's cards (one set, or all). Suggestions only; nothing is changed. */
export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!userHasOpenAiAccess(user.username)) return openAiAccessDeniedResponse();
  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json({ error: "Review unavailable (missing API key)" }, { status: 503 });
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  let q = supabaseServer
    .from("flashcard_cards")
    .select("id,word,part_of_speech,definition,example")
    .eq("user_id", user.id);
  if (parsed.data.setId) q = q.eq("set_id", parsed.data.setId);
  const { data, error } = await q;
  if (error) return NextResponse.json({ error: "Failed to load cards" }, { status: 500 });
  const rows = (data ?? []) as CardRow[];
  if (rows.length === 0) return NextResponse.json({ suggestions: [], reviewed: 0 });

  const byId = new Map(rows.map((r) => [r.id, r]));
  const items = rows.map((r) => ({
    id: r.id,
    word: r.word,
    pos: r.part_of_speech ?? "",
    definition: (r.definition ?? "").slice(0, 400),
    example: htmlToPlain(r.example ?? "").slice(0, 240),
  }));

  const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const batches: (typeof items)[] = [];
  for (let i = 0; i < items.length; i += BATCH) batches.push(items.slice(i, i + BATCH));

  try {
    const results = await Promise.all(
      batches.map(async (batch) => {
        const resp = await openai.chat.completions.create({
          model: MODEL,
          messages: [
            { role: "system", content: SYSTEM },
            { role: "user", content: buildPrompt(batch) },
          ],
          response_format: { type: "json_object" },
          temperature: 0.2,
          max_tokens: 4000,
        });
        const raw = resp.choices[0]?.message?.content ?? "{}";
        const out = responseSchema.safeParse(JSON.parse(raw));
        return out.success ? out.data.suggestions : [];
      }),
    );

    const seen = new Set<string>();
    const suggestions: FlashcardReviewSuggestion[] = [];
    for (const s of results.flat()) {
      const row = byId.get(s.cardId);
      if (!row || seen.has(s.cardId)) continue;
      const current = {
        word: row.word,
        partOfSpeech: row.part_of_speech ?? "",
        definition: row.definition ?? "",
        example: htmlToPlain(row.example ?? ""),
      };
      const changed = (v: string | null | undefined, cur: string) => {
        const t = v?.trim();
        return t && t !== cur.trim() ? t : undefined;
      };
      const pos = changed(s.partOfSpeech, current.partOfSpeech);
      const fix = {
        word: changed(s.word, current.word),
        partOfSpeech:
          pos && (FLASHCARD_REVIEW_POS as readonly string[]).includes(pos) ? pos : undefined,
        definition: changed(s.definition, current.definition),
        example: changed(s.example, current.example),
      };
      if (s.action === "fix" && !fix.word && !fix.partOfSpeech && !fix.definition && !fix.example) {
        continue;
      }
      seen.add(s.cardId);
      suggestions.push({
        cardId: s.cardId,
        action: s.action,
        current,
        ...(s.action === "fix" ? fix : {}),
        reason: s.reason.trim(),
      });
    }
    return NextResponse.json({ suggestions, reviewed: rows.length });
  } catch (e) {
    console.error("[flashcards/review]", e);
    return NextResponse.json({ error: "Review failed. Try again." }, { status: 500 });
  }
}
