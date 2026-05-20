"use client";
import { authFetch } from "@/lib/auth-context";
import type {
  SuggestPlacementResult,
  TidyAllResult,
  TidySetResult,
} from "@/lib/flashcard-set-ai";
export type FlashcardSet = {
    id: string;
    name: string;
    createdAt: string;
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
};
const API = "/api/flashcards";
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
  const res = await authFetch(`${API}/study-meta`);
  return getJson<{ activeCardIds: string[] }>(res);
}

export async function getFlashcardSets(): Promise<FlashcardSet[]> {
    const res = await authFetch(API + "/sets");
    const data = await getJson<Array<{
        id: string;
        name: string;
        created_at: string;
        pinned?: boolean;
        cardCount?: number;
        activeCount?: number;
    }>>(res);
    return data.map((r) => ({
        id: r.id,
        name: r.name,
        createdAt: r.created_at,
        pinned: r.pinned ?? false,
        cardCount: r.cardCount ?? 0,
        activeCount: r.activeCount ?? 0,
    }));
}
export type FlashcardWithSetName = Flashcard & { setName: string };

export async function getAllFlashcards(): Promise<FlashcardWithSetName[]> {
    const res = await authFetch(`${API}/cards`);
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
        }>;
    }>(res);
    return (data.cards ?? []).map((r) => ({
        id: r.id,
        setId: r.setId,
        setName: r.setName,
        word: r.word,
        definition: r.definition ?? "",
        example: r.example ?? "",
        partOfSpeech: r.partOfSpeech ?? "other",
        ipa: r.ipa?.trim() || undefined,
        isActive: r.isActive === true,
        createdAt: r.createdAt,
    }));
}

export async function getFlashcardsBySet(setId: string): Promise<Flashcard[]> {
    const res = await authFetch(`${API}/sets/${setId}/cards`);
    const data = await getJson<Array<{
        id: string;
        set_id: string;
        word: string;
        definition: string;
        example: string;
        partOfSpeech?: string;
        ipa?: string;
        isActive?: boolean;
        created_at: string;
    }>>(res);
    return data.map((r) => ({
        id: r.id,
        setId: r.set_id,
        word: r.word,
        definition: r.definition ?? "",
        example: r.example ?? "",
        partOfSpeech: r.partOfSpeech ?? "other",
        ipa: r.ipa?.trim() || undefined,
        isActive: r.isActive === true,
        createdAt: r.created_at,
    }));
}
export async function createFlashcardSet(name: string): Promise<FlashcardSet> {
    const res = await authFetch(API + "/sets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() || "New set" }),
    });
    const r = await getJson<{
        id: string;
        name: string;
        created_at: string;
        pinned?: boolean;
    }>(res);
    return { id: r.id, name: r.name, createdAt: r.created_at, pinned: r.pinned ?? false };
}
export async function updateFlashcardSet(setId: string, name: string): Promise<FlashcardSet | null> {
    const res = await authFetch(`${API}/sets/${setId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() || name }),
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
export async function setFlashcardPinned(setId: string, pinned: boolean): Promise<FlashcardSet | null> {
    const res = await authFetch(`${API}/sets/${setId}`, {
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
  const res = await authFetch(`${API}/suggest-placement`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      word: word.trim(),
      ...(definition?.trim() ? { definition: definition.trim() } : {}),
    }),
  });
  return getJson<SuggestPlacementResult>(res);
}

export async function tidyFlashcardSet(setId: string): Promise<TidySetResult> {
  const res = await authFetch(`${API}/sets/${encodeURIComponent(setId)}/tidy`, {
    method: "POST",
  });
  return getJson<TidySetResult>(res);
}

export async function tidyAllFlashcardSets(): Promise<TidyAllResult> {
  const res = await authFetch(`${API}/tidy-all`, { method: "POST" });
  return getJson<TidyAllResult>(res);
}

export async function deleteFlashcardSet(setId: string): Promise<void> {
    const res = await authFetch(`${API}/sets/${setId}`, { method: "DELETE" });
    await getJson(res);
}
export async function addFlashcard(
    setId: string,
    word: string,
    definition: string,
    example: string = "",
    partOfSpeech?: string,
    ipa?: string,
): Promise<Flashcard> {
    const body: Record<string, string> = {
        word: word.trim(),
        definition: definition.trim(),
        example: example.trim(),
    };
    if (partOfSpeech && partOfSpeech.trim())
        body.part_of_speech = partOfSpeech.trim().toLowerCase();
    const ipaTrim = ipa?.trim();
    if (ipaTrim) body.ipa = ipaTrim;
    const res = await authFetch(`${API}/sets/${setId}/cards`, {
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
        vocabDailyCount?: number | null;
        vocabDailyCompleted?: boolean;
    }>(res);
    if (typeof r.vocabDailyCount === "number") {
        import("@/components/daily-tasks/daily-tasks-auto-detect")
            .then(({ publishVocabCounterFromServer }) =>
                publishVocabCounterFromServer(
                    r.vocabDailyCount!,
                    r.vocabDailyCompleted === true,
                ),
            )
            .catch(() => {});
    }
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
    };
}

export async function setFlashcardActive(
    cardId: string,
    isActive: boolean,
): Promise<Flashcard | null> {
    const res = await authFetch(`${API}/cards/${cardId}`, {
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
    }>(res);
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
    };
}
export async function deleteFlashcard(id: string): Promise<void> {
    const res = await authFetch(`${API}/cards/${id}`, { method: "DELETE" });
    await getJson(res);
}
export async function updateFlashcard(
    id: string,
    word: string,
    definition: string,
    example: string = "",
    ipa?: string,
): Promise<Flashcard | null> {
    const body: Record<string, string> = {
        word: word.trim(),
        definition: definition.trim(),
        example: example.trim(),
        ipa: ipa?.trim() ?? "",
    };
    const res = await authFetch(`${API}/cards/${id}`, {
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
    }>(res);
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
    };
}
export async function moveFlashcardToSet(
    cardId: string,
    targetSetId: string,
): Promise<Flashcard | null> {
    const res = await authFetch(`${API}/cards/${cardId}`, {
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
    };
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
    };
}
