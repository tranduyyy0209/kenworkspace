import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { incrementDailyTaskCounterServer } from "@/lib/daily-task-counter-server";
import { normalizeFlashcardIpa } from "@/lib/flashcard-ipa";
import { supabaseServer } from "@/lib/supabase-server";

const CARD_POS = new Set([
  "noun",
  "verb",
  "adjective",
  "adverb",
  "phrase",
  "other",
]);

function normalizeCardPartOfSpeech(raw: unknown): string {
  if (typeof raw !== "string") return "other";
  const v = raw.trim().toLowerCase();
  return CARD_POS.has(v) ? v : "other";
}
export async function GET(req: Request, { params }: {
    params: Promise<{
        setId: string;
    }>;
}) {
    const user = await getAuthUser(req);
    if (!user)
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { setId } = await params;
    try {
        const { data, error } = await supabaseServer
            .from("flashcard_cards")
            .select(
                "id,set_id,word,definition,example,part_of_speech,ipa,is_active,created_at",
            )
            .eq("set_id", setId)
            .eq("user_id", user.id)
            .order("is_active", { ascending: false })
            .order("created_at", { ascending: false });
        if (error)
            throw error;
        const cards = (data ?? []).map((r) => ({
            id: r.id,
            setId: r.set_id,
            word: r.word,
            definition: r.definition ?? "",
            example: r.example ?? "",
            partOfSpeech: (r.part_of_speech as string) ?? "other",
            ipa: (r.ipa as string | null) ?? undefined,
            isActive: r.is_active === true,
            createdAt: r.created_at,
        }));
        return NextResponse.json(cards);
    }
    catch (e) {
        console.error("flashcards cards GET", e);
        return NextResponse.json({ error: "Failed to load cards" }, { status: 500 });
    }
}
export async function POST(req: Request, { params }: {
    params: Promise<{
        setId: string;
    }>;
}) {
    const user = await getAuthUser(req);
    if (!user)
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { setId } = await params;
    try {
        const body = await req.json();
        const word = typeof body?.word === "string" ? body.word.trim() : "";
        const definition = typeof body?.definition === "string" ? body.definition.trim() : "";
        const example = typeof body?.example === "string" ? body.example.trim() : "";
        const part_of_speech = normalizeCardPartOfSpeech(body?.part_of_speech);
        const ipa = normalizeFlashcardIpa(body?.ipa);
        const MAX_ACTIVE = 5;
        const { count: activeCount, error: countErr } = await supabaseServer
            .from("flashcard_cards")
            .select("id", { count: "exact", head: true })
            .eq("set_id", setId)
            .eq("user_id", user.id)
            .eq("is_active", true);
        if (countErr)
            throw countErr;
        const autoActive = (activeCount ?? 0) < MAX_ACTIVE;

        const { data, error } = await supabaseServer
            .from("flashcard_cards")
            .insert({
                user_id: user.id,
                set_id: setId,
                word,
                definition,
                example,
                part_of_speech,
                ipa,
                is_active: autoActive,
            })
            .select(
                "id,set_id,word,definition,example,part_of_speech,ipa,is_active,created_at",
            )
            .single();
        if (error)
            throw error;

        const vocabCounter = await incrementDailyTaskCounterServer(
            supabaseServer,
            user.id,
            "vocab",
            "vocab_10",
        );

        return NextResponse.json({
            id: data.id,
            setId: data.set_id,
            word: data.word,
            definition: data.definition ?? "",
            example: data.example ?? "",
            partOfSpeech: data.part_of_speech ?? "other",
            ipa: data.ipa ?? undefined,
            isActive: data.is_active === true,
            createdAt: data.created_at,
            vocabDailyCount: vocabCounter?.value ?? null,
            vocabDailyCompleted: vocabCounter?.completed ?? false,
        });
    }
    catch (e) {
        console.error("flashcards cards POST", e);
        return NextResponse.json({ error: "Failed to add card" }, { status: 500 });
    }
}
