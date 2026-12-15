"use client";
import { ieltsGuestFetch } from "@/lib/ielts-guest-fetch";
import type { FlashcardReviewApplyItem, FlashcardReviewSuggestion } from "@/lib/flashcard-review";
import type { FlashcardSenseSnapshot } from "@/lib/flashcard-sense-snapshot";
import type { FlashcardRegister } from "@/lib/flashcard-set-topics";
import type { SuggestPlacementResult } from "@/lib/flashcard-set-ai";

export type { FlashcardSenseSnapshot };
export type FlashcardSet = {
    id: string;
    name: string;
    createdAt: string;
    topic?: FlashcardRegister;
    pinned?: boolean;
    cardCount?: number;
    activeCount?: number;
};
export type Flashcard = {
    id: string;
    setId: string;
    word: string;
    definition: string;
    example: string;
    createdAt: string;
    partOfSpeech?: string;
    ipa?: string;
    isActive?: boolean;
    senseSnapshot?: FlashcardSenseSnapshot;
};

function mapFlashcardFromApi(r: {
    id: string;
    setId: string;
    word: string;
    definition?: string;
    example?: string;
    partOfSpeech?: string;
    ipa?: string;
    isActive?: boolean;
    createdAt: string;
    senseSnapshot?: FlashcardSenseSnapshot;
}): Flashcard {
    return {
        id: r.id,
        setId: r.setId,
        word: r.word,
        definition: r.definition ?? "",
        example: r.example ?? "",
        partOfSpeech: r.partOfSpeech ?? "other",
        ipa: r.ipa?.trim() || undefined,
        isActive: r.isActive === true,
        createdAt: r.createdAt,
        ...(r.senseSnapshot ? { senseSnapshot: r.senseSnapshot } : {}),
    };
}
const API = "/api/flashcards";

export const FLASHCARD_CHANGED_EVENT = "flashcard-changed";

let bulkMutationDepth = 0;
let notifyDebounceTimer: ReturnType<typeof setTimeout> | null = null;

let allCardsCache: FlashcardWithSetName[] | null = null;
let allCardsInflight: Promise<FlashcardWithSetName[]> | null = null;
let setsCache: FlashcardSet[] | null = null;
let setsInflight: Promise<FlashcardSet[]> | null = null;
const cardsBySetCache = new Map<string, Flashcard[]>();
const cardsBySetInflight = new Map<string, Promise<Flashcard[]>>();

export function invalidateFlashcardListCaches(): void {
    allCardsCache = null;
    setsCache = null;
    cardsBySetCache.clear();
}

/** Batch many card writes — one cache bust + one change event at the end. */
export async function runFlashcardBulkMutation<T>(
    fn: () => Promise<T>,
): Promise<T> {
    bulkMutationDepth++;
    try {
        return await fn();
    } finally {
        bulkMutationDepth--;
        if (bulkMutationDepth === 0) {
            invalidateFlashcardListCaches();
            notifyFlashcardChanged();
        }
    }
}

function notifyFlashcardChanged(cardId?: string) {
    if (typeof window === "undefined") return;
    if (bulkMutationDepth > 0) return;
    if (notifyDebounceTimer) clearTimeout(notifyDebounceTimer);
    notifyDebounceTimer = setTimeout(() => {
        notifyDebounceTimer = null;
        invalidateFlashcardListCaches();
        window.dispatchEvent(
            new CustomEvent(FLASHCARD_CHANGED_EVENT, {
                detail: { cardId: cardId?.trim() || null },
            }),
        );
    }, 250);
}

async function getJson<T>(res: Response): Promise<T> {
    const data = await res.json();
    if (!res.ok)
        throw new Error((data as {
            error?: string;
        })?.error ?? "Request failed");
    return data as T;
}
export class FlashcardMoveConflictError extends Error {
    constructor() {
        super("flashcard_move_conflict");
        this.name = "FlashcardMoveConflictError";
    }
}

export class FlashcardActiveLimitError extends Error {
    readonly limit: number;
    constructor(limit: number) {
        super("flashcard_active_limit");
        this.name = "FlashcardActiveLimitError";
        this.limit = limit;
    }
}
export async function getFlashcardStudyMeta(): Promise<{
  activeCardIds: string[];
}> {
  const res = await ieltsGuestFetch(`${API}/study-meta`);
  return getJson<{ activeCardIds: string[] }>(res);
}

export async function getFlashcardSets(): Promise<FlashcardSet[]> {
    if (setsCache) return setsCache;
    if (setsInflight) return setsInflight;
    setsInflight = (async () => {
        const res = await ieltsGuestFetch(API + "/sets");
        const data = await getJson<Array<{
            id: string;
            name: string;
            createdAt?: string;
            created_at?: string;
            topic?: FlashcardRegister;
            pinned?: boolean;
            cardCount?: number;
            activeCount?: number;
        }>>(res);
        const mapped = data.map((r) => ({
            id: r.id,
            name: r.name,
            createdAt: r.createdAt ?? r.created_at ?? "",
            topic: r.topic,
            pinned: r.pinned ?? false,
            cardCount: r.cardCount ?? 0,
            activeCount: r.activeCount ?? 0,
        }));
        setsCache = mapped;
        return mapped;
    })().finally(() => {
        setsInflight = null;
    });
    return setsInflight;
}
export type FlashcardWithSetName = Flashcard & { setName: string };

export async function getAllFlashcards(): Promise<FlashcardWithSetName[]> {
    if (allCardsCache) return allCardsCache;
    if (allCardsInflight) return allCardsInflight;
    allCardsInflight = (async () => {
        const res = await ieltsGuestFetch(`${API}/cards`);
        const data = await getJson<{
            cards: Array<{
                id: string;
                setId: string;
                setName: string;
                word: string;
                definition: string;
                example: string;
                partOfSpeech?: string;
                ipa?: string;
                isActive?: boolean;
                createdAt: string;
                senseSnapshot?: FlashcardSenseSnapshot;
            }>;
        }>(res);
        const mapped = (data.cards ?? []).map((r) => ({
            ...mapFlashcardFromApi(r),
            setName: r.setName,
        }));
        allCardsCache = mapped;
        return mapped;
    })().finally(() => {
        allCardsInflight = null;
    });
    return allCardsInflight;
}

export async function getFlashcardsBySet(setId: string): Promise<Flashcard[]> {
    const cached = cardsBySetCache.get(setId);
    if (cached) return cached;
    const inflight = cardsBySetInflight.get(setId);
    if (inflight) return inflight;
    const promise = (async () => {
        const res = await ieltsGuestFetch(`${API}/sets/${setId}/cards`);
        const data = await getJson<Array<{
            id: string;
            setId?: string;
            set_id?: string;
            word: string;
            definition: string;
            example: string;
            partOfSpeech?: string;
            ipa?: string;
            isActive?: boolean;
            createdAt?: string;
            created_at?: string;
            senseSnapshot?: FlashcardSenseSnapshot;
        }>>(res);
        const mapped = data.map((r) =>
            mapFlashcardFromApi({
                id: r.id,
                setId: r.setId ?? r.set_id ?? "",
                word: r.word,
                definition: r.definition,
                example: r.example,
                partOfSpeech: r.partOfSpeech,
                ipa: r.ipa,
                isActive: r.isActive,
                createdAt: r.createdAt ?? r.created_at ?? "",
                senseSnapshot: r.senseSnapshot,
            }),
        );
        cardsBySetCache.set(setId, mapped);
        return mapped;
    })().finally(() => {
        cardsBySetInflight.delete(setId);
    });
    cardsBySetInflight.set(setId, promise);
    return promise;
}
export async function createFlashcardSet(
    name: string,
    topic?: FlashcardRegister,
): Promise<FlashcardSet> {
    const res = await ieltsGuestFetch(API + "/sets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            name: name.trim() || "New set",
            ...(topic ? { topic } : {}),
        }),
    });
    const r = await getJson<{
        id: string;
        name: string;
        createdAt?: string;
        created_at?: string;
        topic?: FlashcardRegister;
        pinned?: boolean;
    }>(res);
    invalidateFlashcardListCaches();
    return {
        id: r.id,
        name: r.name,
        createdAt: r.createdAt ?? r.created_at ?? "",
        topic: r.topic,
        pinned: r.pinned ?? false,
    };
}

export async function updateFlashcardSet(
    setId: string,
    patch: string | { name?: string; topic?: FlashcardRegister },
): Promise<FlashcardSet | null> {
    const body =
        typeof patch === "string"
            ? { name: patch.trim() || patch }
            : {
                  ...(patch.name !== undefined
                      ? { name: patch.name.trim() || patch.name }
                      : {}),
                  ...(patch.topic !== undefined ? { topic: patch.topic } : {}),
              };
    const res = await ieltsGuestFetch(`${API}/sets/${setId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    if (res.status === 404)
        return null;
    const r = await getJson<{
        id: string;
        name: string;
        createdAt?: string;
        created_at?: string;
        topic?: FlashcardRegister;
        pinned?: boolean;
    }>(res);
    return {
        id: r.id,
        name: r.name,
        createdAt: r.createdAt ?? r.created_at ?? "",
        topic: r.topic,
        pinned: r.pinned ?? false,
    };
}
export async function setFlashcardPinned(setId: string, pinned: boolean): Promise<FlashcardSet | null> {
    const res = await ieltsGuestFetch(`${API}/sets/${setId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pinned }),
    });
    if (res.status === 404)
        return null;
    const r = await getJson<{
        id: string;
        name: string;
        created_at: string;
        pinned?: boolean;
    }>(res);
    return { id: r.id, name: r.name, createdAt: r.created_at, pinned: r.pinned ?? false };
}

export async function suggestFlashcardPlacement(
  word: string,
  definition?: string,
): Promise<SuggestPlacementResult> {
  const res = await ieltsGuestFetch(`${API}/suggest-placement`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      word: word.trim(),
      ...(definition?.trim() ? { definition: definition.trim() } : {}),
    }),
  });
  return getJson<SuggestPlacementResult>(res);
}

export async function reviewFlashcards(setId?: string): Promise<{
  suggestions: FlashcardReviewSuggestion[];
  reviewed: number;
}> {
  const res = await ieltsGuestFetch(`${API}/review`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(setId ? { setId } : {}),
  });
  const data = await getJson<{
    suggestions?: FlashcardReviewSuggestion[];
    reviewed?: number;
    error?: string;
  }>(res);
  if (data.error) throw new Error(data.error);
  return { suggestions: data.suggestions ?? [], reviewed: data.reviewed ?? 0 };
}

export async function applyFlashcardReview(
  items: FlashcardReviewApplyItem[],
): Promise<{ fixed: number; deleted: number }> {
  const res = await ieltsGuestFetch(`${API}/review/apply`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items }),
  });
  const data = await getJson<{ fixed?: number; deleted?: number; error?: string }>(res);
  if (data.error) throw new Error(data.error);
  invalidateFlashcardListCaches();
  return { fixed: data.fixed ?? 0, deleted: data.deleted ?? 0 };
}

export async function deleteFlashcardSet(setId: string): Promise<void> {
    const res = await ieltsGuestFetch(`${API}/sets/${setId}`, { method: "DELETE" });
    await getJson(res);
    invalidateFlashcardListCaches();
}
export async function addFlashcard(
    setId: string,
    word: string,
    definition: string,
    example: string = "",
    partOfSpeech?: string,
    ipa?: string,
    senseSnapshot?: FlashcardSenseSnapshot,
): Promise<Flashcard> {
    const body: Record<string, unknown> = {
        word: word.trim(),
        definition: definition.trim(),
        example: example.trim(),
    };
    if (partOfSpeech && partOfSpeech.trim())
        body.part_of_speech = partOfSpeech.trim().toLowerCase();
    const ipaTrim = ipa?.trim();
    if (ipaTrim) body.ipa = ipaTrim;
    if (senseSnapshot) body.sense_snapshot = senseSnapshot;
    const res = await ieltsGuestFetch(`${API}/sets/${setId}/cards`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    const r = await getJson<{
        id: string;
        setId: string;
        word: string;
        definition: string;
        example: string;
        partOfSpeech?: string;
        ipa?: string;
        isActive?: boolean;
        createdAt: string;
        senseSnapshot?: FlashcardSenseSnapshot;
        vocabDailyCount?: number | null;
        vocabDailyCompleted?: boolean;
    }>(res);
    import("@/lib/vocab-save-daily-counter")
        .then(({ applyVocabSaveDailyCounterFromResponse }) =>
            applyVocabSaveDailyCounterFromResponse(r, 1),
        )
        .catch(() => {});
    notifyFlashcardChanged(r.id);
    return mapFlashcardFromApi(r);
}

export async function setFlashcardActive(
    cardId: string,
    isActive: boolean,
): Promise<Flashcard | null> {
    const res = await ieltsGuestFetch(`${API}/cards/${cardId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive }),
    });
    if (res.status === 404) return null;
    if (res.status === 409) {
        const data = (await res.json()) as { limit?: number };
        throw new FlashcardActiveLimitError(data.limit ?? 5);
    }
    const r = await getJson<{
        id: string;
        setId: string;
        word: string;
        definition: string;
        example: string;
        partOfSpeech?: string;
        ipa?: string;
        isActive?: boolean;
        createdAt: string;
        senseSnapshot?: FlashcardSenseSnapshot;
    }>(res);
    return mapFlashcardFromApi(r);
}
export async function deleteFlashcard(id: string): Promise<void> {
    const res = await ieltsGuestFetch(`${API}/cards/${id}`, { method: "DELETE" });
    const r = await getJson<{
        ok?: boolean;
        vocabDailyCount?: number | null;
        vocabDailyCompleted?: boolean;
    }>(res);
    import("@/lib/vocab-save-daily-counter")
        .then(({ applyVocabSaveDailyCounterFromResponse }) =>
            applyVocabSaveDailyCounterFromResponse(r, 1),
        )
        .catch(() => {});
    notifyFlashcardChanged(id);
}
export async function updateFlashcard(
    id: string,
    word: string,
    definition: string,
    example: string = "",
    ipa?: string,
    senseSnapshot?: FlashcardSenseSnapshot | null,
    opts?: { skipNotify?: boolean; skipDailyCounter?: boolean },
): Promise<Flashcard | null> {
    const body: Record<string, unknown> = {
        word: word.trim(),
        definition: definition.trim(),
        example: example.trim(),
        ipa: ipa?.trim() ?? "",
    };
    if (senseSnapshot !== undefined) {
        body.sense_snapshot = senseSnapshot;
    }
    const res = await ieltsGuestFetch(`${API}/cards/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    if (res.status === 404)
        return null;
    const r = await getJson<{
        id: string;
        setId: string;
        word: string;
        definition: string;
        example: string;
        partOfSpeech?: string;
        ipa?: string;
        isActive?: boolean;
        createdAt: string;
        senseSnapshot?: FlashcardSenseSnapshot;
        vocabDailyCount?: number | null;
        vocabDailyCompleted?: boolean;
    }>(res);
    if (!opts?.skipDailyCounter) {
        import("@/lib/vocab-save-daily-counter")
            .then(({ applyVocabSaveDailyCounterFromResponse }) =>
                applyVocabSaveDailyCounterFromResponse(r, 1),
            )
            .catch(() => {});
    }
    if (!opts?.skipNotify) {
        notifyFlashcardChanged(id);
    } else {
        invalidateFlashcardListCaches();
    }
    return mapFlashcardFromApi(r);
}
export async function moveFlashcardToSet(
    cardId: string,
    targetSetId: string,
): Promise<Flashcard | null> {
    const res = await ieltsGuestFetch(`${API}/cards/${cardId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ setId: targetSetId.trim() }),
    });
    const data: unknown = await res.json();
    if (res.status === 404)
        return null;
    if (res.status === 409)
        throw new FlashcardMoveConflictError();
    if (!res.ok) {
        const err =
            typeof data === "object" &&
            data !== null &&
            "error" in data &&
            typeof (data as { error?: string }).error === "string"
                ? (data as { error: string }).error
                : "Request failed";
        throw new Error(err);
    }
    const r = data as {
        id: string;
        setId: string;
        word: string;
        definition: string;
        example: string;
        partOfSpeech?: string;
        ipa?: string;
        isActive?: boolean;
        createdAt: string;
        senseSnapshot?: FlashcardSenseSnapshot;
    };
    notifyFlashcardChanged(cardId);
    return mapFlashcardFromApi(r);
}
