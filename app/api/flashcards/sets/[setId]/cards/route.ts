import { NextResponse } from "next/server";
import { resolveIeltsGuestOrAuthUser } from "@/lib/resolve-ielts-guest-user";
import { incrementVocabSaveCountersServer } from "@/lib/vocab-save-daily-counter";
import { supabaseServer } from "@/lib/supabase-server";
import {
    buildFlashcardInsertPayload,
    FLASHCARD_CARD_SELECT,
    mapFlashcardRow,
    type FlashcardApiRow,
} from "@/lib/flashcard-api-map";
export async function GET(req: Request, { params }: {
    params: Promise<{
        setId: string;
    }>;
}) {
    const user = await resolveIeltsGuestOrAuthUser(req);
    if (!user)
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { setId } = await params;
    try {
        const { data, error } = await supabaseServer
            .from("flashcard_cards")
            .select(FLASHCARD_CARD_SELECT)
            .eq("set_id", setId)
            .eq("user_id", user.id)
            .order("is_active", { ascending: false })
            .order("created_at", { ascending: false });
        if (error)
            throw error;
        const cards = (data ?? []).map((r) =>
            mapFlashcardRow(r as FlashcardApiRow),
        );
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
    const user = await resolveIeltsGuestOrAuthUser(req);
    if (!user)
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { setId } = await params;
    try {
        const body = await req.json();
        const built = buildFlashcardInsertPayload(body);
        if ("error" in built) {
            return NextResponse.json({ error: built.error }, { status: 400 });
        }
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
                word: built.word,
                definition: built.definition,
                example: built.example,
                part_of_speech: built.part_of_speech,
                ipa: built.ipa,
                sense_snapshot: built.sense_snapshot,
                ...(built.short_definition
                    ? { short_definition: built.short_definition }
                    : {}),
                is_active: autoActive,
            })
            .select(FLASHCARD_CARD_SELECT)
            .single();
        if (error)
            throw error;

        const vocabCounter = await incrementVocabSaveCountersServer(
            supabaseServer,
            user.id,
            1,
        );

        return NextResponse.json({
            ...mapFlashcardRow(data as FlashcardApiRow),
            vocabDailyCount: vocabCounter?.vocabDailyCount ?? null,
            vocabDailyCompleted: vocabCounter?.vocabDailyCompleted ?? false,
        });
    }
    catch (e) {
        console.error("flashcards cards POST", e);
        return NextResponse.json({ error: "Failed to add card" }, { status: 500 });
    }
}
