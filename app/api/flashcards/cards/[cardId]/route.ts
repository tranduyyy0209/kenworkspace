import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { normalizeFlashcardIpa } from "@/lib/flashcard-ipa";
import { supabaseServer } from "@/lib/supabase-server";
import {
    FLASHCARD_CARD_SELECT,
    mapFlashcardRow,
    normalizeCardPartOfSpeech,
    type FlashcardApiRow,
} from "@/lib/flashcard-api-map";
import {
    legacyFieldsFromSnapshot,
    parseFlashcardSenseSnapshot,
} from "@/lib/flashcard-sense-snapshot";
import { incrementVocabSaveCountersServer } from "@/lib/vocab-save-daily-counter";

const MAX_ACTIVE_PER_SET = 5;

function patchCountsForVocabDaily(updates: Record<string, unknown>): boolean {
  return (
    "word" in updates ||
    "definition" in updates ||
    "example" in updates ||
    "ipa" in updates ||
    "sense_snapshot" in updates ||
    "part_of_speech" in updates ||
    "short_definition" in updates
  );
}

async function attachVocabDailyCounter(
  userId: string,
  payload: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const vocabCounter = await incrementVocabSaveCountersServer(
    supabaseServer,
    userId,
    1,
  );
  return {
    ...payload,
    vocabDailyCount: vocabCounter?.vocabDailyCount ?? null,
    vocabDailyCompleted: vocabCounter?.vocabDailyCompleted ?? false,
  };
}

export async function PATCH(req: Request, { params }: {
    params: Promise<{
        cardId: string;
    }>;
}) {
    const user = await getAuthUser(req);
    if (!user)
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { cardId } = await params;
    try {
        const body = await req.json();
        const word = typeof body?.word === "string" ? body.word.trim() : undefined;
        const definition = typeof body?.definition === "string" ? body.definition.trim() : undefined;
        const example = typeof body?.example === "string" ? body.example.trim() : undefined;
        const setIdRaw = body?.setId;
        const setId =
            typeof setIdRaw === "string" && setIdRaw.trim().length > 0
                ? setIdRaw.trim()
                : undefined;
        const isActiveRaw = body?.isActive;
        const isActive =
            typeof isActiveRaw === "boolean" ? isActiveRaw : undefined;
        const ipaProvided = Object.prototype.hasOwnProperty.call(body ?? {}, "ipa");
        const ipa = ipaProvided ? normalizeFlashcardIpa(body?.ipa) : undefined;
        const snapshotProvided =
            Object.prototype.hasOwnProperty.call(body ?? {}, "sense_snapshot") ||
            Object.prototype.hasOwnProperty.call(body ?? {}, "senseSnapshot");
        const snapshot = snapshotProvided
            ? parseFlashcardSenseSnapshot(
                  body?.sense_snapshot ?? body?.senseSnapshot,
              )
            : undefined;
        if (
            word === undefined &&
            definition === undefined &&
            example === undefined &&
            setId === undefined &&
            isActive === undefined &&
            !ipaProvided &&
            !snapshotProvided
        ) {
            return NextResponse.json(
                {
                    error:
                        "word, definition, example, ipa, setId, isActive, or sense_snapshot required",
                },
                { status: 400 },
            );
        }
        const updates: {
            word?: string;
            definition?: string;
            example?: string;
            ipa?: string | null;
            set_id?: string;
            is_active?: boolean;
            sense_snapshot?: unknown;
            part_of_speech?: string;
            short_definition?: string;
        } = {};
        if (word !== undefined)
            updates.word = word;
        if (definition !== undefined)
            updates.definition = definition;
        if (example !== undefined)
            updates.example = example;
        if (ipaProvided)
            updates.ipa = ipa;
        if (snapshot) {
            updates.sense_snapshot = snapshot;
            const legacy = legacyFieldsFromSnapshot(snapshot);
            if (definition === undefined)
                updates.definition = legacy.definition;
            if (!body?.part_of_speech)
                updates.part_of_speech = legacy.part_of_speech;
            if (!ipaProvided && legacy.ipa)
                updates.ipa = legacy.ipa;
            updates.short_definition = legacy.shortMeaning;
        } else if (snapshotProvided) {
            updates.sense_snapshot = null;
        }
        if (typeof body?.part_of_speech === "string") {
            updates.part_of_speech = normalizeCardPartOfSpeech(
                body.part_of_speech,
            );
        }
        if (setId !== undefined) {
            const { data: targetSet, error: setErr } = await supabaseServer
                .from("flashcard_sets")
                .select("id")
                .eq("id", setId)
                .eq("user_id", user.id)
                .maybeSingle();
            if (setErr)
                throw setErr;
            if (!targetSet) {
                return NextResponse.json({ error: "Set not found" }, { status: 404 });
            }
            updates.set_id = setId;
        }
        if (isActive !== undefined) {
            const { data: cardRow, error: cardErr } = await supabaseServer
                .from("flashcard_cards")
                .select("set_id,is_active")
                .eq("id", cardId)
                .eq("user_id", user.id)
                .maybeSingle();
            if (cardErr)
                throw cardErr;
            if (!cardRow) {
                return NextResponse.json({ error: "Not found" }, { status: 404 });
            }
            const targetSetId = (setId ?? cardRow.set_id) as string;
            if (isActive && cardRow.is_active !== true) {
                const { count, error: countErr } = await supabaseServer
                    .from("flashcard_cards")
                    .select("id", { count: "exact", head: true })
                    .eq("set_id", targetSetId)
                    .eq("user_id", user.id)
                    .eq("is_active", true);
                if (countErr)
                    throw countErr;
                if ((count ?? 0) >= MAX_ACTIVE_PER_SET) {
                    return NextResponse.json(
                        { error: "active_limit_reached", limit: MAX_ACTIVE_PER_SET },
                        { status: 409 },
                    );
                }
            }
            updates.is_active = isActive;
        }
        if (Object.keys(updates).length === 0) {
            return NextResponse.json({ error: "No updates" }, { status: 400 });
        }
        const { data, error } = await supabaseServer
            .from("flashcard_cards")
            .update(updates)
            .eq("id", cardId)
            .eq("user_id", user.id)
            .select(FLASHCARD_CARD_SELECT)
            .single();
        if (error) {
            if (error.code === "23505") {
                return NextResponse.json(
                    { error: "duplicate_word_in_set" },
                    { status: 409 },
                );
            }
            throw error;
        }
        const row = mapFlashcardRow(data as FlashcardApiRow);
        const countsDaily = patchCountsForVocabDaily(
            updates as Record<string, unknown>,
        );
        if (countsDaily) {
            return NextResponse.json(
                await attachVocabDailyCounter(user.id, {
                    ...(row as unknown as Record<string, unknown>),
                }),
            );
        }
        return NextResponse.json(row);
    }
    catch (e) {
        console.error("flashcards card PATCH", e);
        return NextResponse.json({ error: "Failed to update card" }, { status: 500 });
    }
}
export async function DELETE(req: Request, { params }: {
    params: Promise<{
        cardId: string;
    }>;
}) {
    const user = await getAuthUser(req);
    if (!user)
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { cardId } = await params;
    try {
        const { error } = await supabaseServer
            .from("flashcard_cards")
            .delete()
            .eq("id", cardId)
            .eq("user_id", user.id);
        if (error)
            throw error;
        return NextResponse.json(
            await attachVocabDailyCounter(user.id, { ok: true }),
        );
    }
    catch (e) {
        console.error("flashcards card DELETE", e);
        return NextResponse.json({ error: "Failed to delete card" }, { status: 500 });
    }
}
