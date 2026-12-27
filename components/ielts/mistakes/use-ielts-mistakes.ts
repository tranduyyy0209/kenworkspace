"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { authFetch, useAuth } from "@/lib/auth-context";
import { isDue, REDO_DONE_STAGE } from "@/lib/ielts-mistakes/schedule";
import type { IeltsMistake, IeltsParaphraseCard } from "@/lib/ielts-mistakes/types";

/** The day a question fell due: questions due the same day are mixed, not taken in import order. */
function dueDay(iso: string): number {
  return Math.floor(Date.parse(iso) / 86_400_000);
}

/** A number for `id` that changes each day, so the order among equals differs day to day (same on every device). */
function mixOfDay(id: string, day: string): number {
  let h = 2166136261;
  for (const c of `${day}:${id}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
import { MistakeApiError } from "@/components/ielts/mistakes/mistakes-i18n";

type MistakesLoadState = "loading" | "ready" | "missing_table" | "signed_out" | "error";

export type MistakeInput = {
  skill: IeltsMistake["skill"];
  setId: string | null;
  testId: string | null;
  part: number | null;
  questionNumbers: number[];
  category: IeltsMistake["category"];
  note: string;
  fix: string;
  userAnswer?: string;
  targetWord?: string;
  source?: "manual" | "review";
  card?: { front: string; back: string } | null;
};

async function readJson<T>(res: Response): Promise<T & { error?: string; code?: string }> {
  return (await res.json().catch(() => ({}))) as T & { error?: string; code?: string };
}

/** Throws the API's error code (translated by the UI with `errorText`). */
function apiFail(data: { error?: string; code?: string }): never {
  throw new MistakeApiError(data.code ?? "", data.error ?? "");
}

export async function createMistake(
  input: MistakeInput,
): Promise<{ mistake: IeltsMistake; card: IeltsParaphraseCard | null }> {
  const res = await authFetch("/api/ielts-mistakes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = await readJson<{ mistake: IeltsMistake; card: IeltsParaphraseCard | null }>(res);
  if (!res.ok) apiFail(data);
  return data;
}

/** Logged while practising (not from the old Excel file) and not redone yet. */
const isNewRedo = (m: IeltsMistake) => m.source !== "import" && m.redoAttempts === 0;

export function useIeltsMistakes() {
  const { user, isLoading: authLoading } = useAuth();
  const [state, setState] = useState<MistakesLoadState>("loading");
  /** API error code of the last failed load ("" when unknown). */
  const [error, setError] = useState("");
  const [mistakes, setMistakes] = useState<IeltsMistake[]>([]);
  const [cards, setCards] = useState<IeltsParaphraseCard[]>([]);
  // Re-evaluated "now" so due counts refresh after a session without a reload.
  const [now, setNow] = useState(() => Date.now());

  const reload = useCallback(async () => {
    if (!user) return;
    setState((s) => (s === "ready" ? s : "loading"));
    try {
      const res = await authFetch("/api/ielts-mistakes");
      const data = await readJson<{ mistakes: IeltsMistake[]; cards: IeltsParaphraseCard[] }>(res);
      if (!res.ok) {
        if (data.code === "missing_table") {
          setState("missing_table");
          return;
        }
        setError(data.code ?? "");
        setState("error");
        return;
      }
      setMistakes(data.mistakes ?? []);
      setCards(data.cards ?? []);
      setNow(Date.now());
      setState("ready");
    } catch {
      setError("");
      setState("error");
    }
  }, [user]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setState("signed_out");
      return;
    }
    void reload();
  }, [authLoading, user, reload]);

  const add = useCallback(async (input: MistakeInput) => {
    const data = await createMistake(input);
    setMistakes((prev) => [data.mistake, ...prev]);
    if (data.card) setCards((prev) => [...prev, data.card!]);
    return data;
  }, []);

  const update = useCallback(async (id: string, patch: Partial<MistakeInput>) => {
    const res = await authFetch(`/api/ielts-mistakes/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = await readJson<{ mistake: IeltsMistake }>(res);
    if (!res.ok) apiFail(data);
    setMistakes((prev) => prev.map((m) => (m.id === id ? data.mistake : m)));
    return data.mistake;
  }, []);

  const remove = useCallback(async (id: string) => {
    const res = await authFetch(`/api/ielts-mistakes/${id}`, { method: "DELETE" });
    if (!res.ok) apiFail(await readJson(res));
    setMistakes((prev) => prev.filter((m) => m.id !== id));
  }, []);

  /** `correct`: the result of a redo; "skip": not now, it comes back tomorrow. */
  const recordRedo = useCallback(async (id: string, correct: boolean | "skip") => {
    const res = await authFetch(`/api/ielts-mistakes/${id}/redo`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(correct === "skip" ? { skip: true } : { correct }),
    });
    const data = await readJson<{ mistake: IeltsMistake }>(res);
    if (!res.ok) apiFail(data);
    setMistakes((prev) => prev.map((m) => (m.id === id ? data.mistake : m)));
    return data.mistake;
  }, []);

  const addCard = useCallback(
    async (card: { front: string; back: string; context?: string; mistakeId?: string | null }) => {
      const res = await authFetch("/api/ielts-mistakes/cards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(card),
      });
      const data = await readJson<{ card: IeltsParaphraseCard }>(res);
      if (!res.ok) apiFail(data);
      setCards((prev) => [...prev, data.card]);
      return data.card;
    },
    [],
  );

  const patchCard = useCallback(
    async (
      id: string,
      patch: { review: "remember" | "forget" } | { front?: string; back?: string; context?: string; meaning?: string },
    ) => {
      const res = await authFetch(`/api/ielts-mistakes/cards/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await readJson<{ card: IeltsParaphraseCard }>(res);
      if (!res.ok) apiFail(data);
      setCards((prev) => prev.map((c) => (c.id === id ? data.card : c)));
      return data.card;
    },
    [],
  );

  const removeCard = useCallback(async (id: string) => {
    const res = await authFetch(`/api/ielts-mistakes/cards/${id}`, { method: "DELETE" });
    if (!res.ok) apiFail(await readJson(res));
    setCards((prev) => prev.filter((c) => c.id !== id));
  }, []);

  /**
   * Let the AI rewrite cards that have a test question behind them as "question wording →
   * passage wording" (+ meaning). Each card is handled once; quietly does nothing when the
   * new columns or OpenAI are missing. Returns how many cards changed.
   */
  const refineCards = useCallback(async (): Promise<number> => {
    let changed = 0;
    for (let round = 0; round < 5; round++) {
      const res = await authFetch("/api/ielts-mistakes/cards/refine", { method: "POST" });
      if (!res.ok) break;
      const data = await readJson<{ cards: IeltsParaphraseCard[]; remaining: boolean }>(res);
      if (data.cards.length) {
        const byId = new Map(data.cards.map((c) => [c.id, c]));
        setCards((prev) => prev.map((c) => byId.get(c.id) ?? c));
        changed += data.cards.length;
      }
      if (!data.remaining) break;
    }
    return changed;
  }, []);

  /**
   * Gets the cards ready for the quiz, once per visit:
   * 1. vocabulary cards (a word with its Vietnamese meaning) are copied to
   *    Flashcards and left out of the paraphrase review;
   * 2. paraphrase cards without a pattern get one, plus a tip and three
   *    distractors (a few rounds of up to 36 cards).
   * Quietly does nothing on errors: the quiz falls back to other cards' wording.
   */
  const prepareCards = useCallback(async (): Promise<void> => {
    const res = await authFetch("/api/ielts-mistakes/cards/move-vocab", { method: "POST" });
    if (res.ok) {
      const data = await readJson<{ moved: number }>(res);
      if (data.moved > 0) await reload();
    }
    for (let round = 0; round < 4; round++) {
      const r = await authFetch("/api/ielts-mistakes/cards/enrich", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!r.ok) break;
      const data = await readJson<{ cards: IeltsParaphraseCard[]; remaining: boolean }>(r);
      if (data.cards.length) {
        const byId = new Map(data.cards.map((c) => [c.id, c]));
        setCards((prev) => prev.map((c) => byId.get(c.id) ?? c));
      }
      if (!data.remaining) break;
    }
  }, [reload]);

  /** Cards updated elsewhere (e.g. enriched by the quiz) replace their old copies. */
  const mergeCards = useCallback((updated: IeltsParaphraseCard[]) => {
    if (!updated.length) return;
    const byId = new Map(updated.map((c) => [c.id, c]));
    setCards((prev) => prev.map((c) => byId.get(c.id) ?? c));
  }, []);

  const refreshNow = useCallback(() => setNow(Date.now()), []);

  const derived = useMemo(() => {
    const today = new Date(now).toLocaleDateString("en-CA");
    const dueRedo = mistakes
      .filter((m) => m.redoStage < REDO_DONE_STAGE && isDue(m.redoDueAt, now))
      .sort(
        (a, b) =>
          // My own new mistakes first, the latest first; the big old import waits behind them.
          Number(isNewRedo(b)) - Number(isNewRedo(a)) ||
          (isNewRedo(a) ? Date.parse(b.createdAt) - Date.parse(a.createdAt) : 0) ||
          dueDay(a.redoDueAt!) - dueDay(b.redoDueAt!) ||
          mixOfDay(a.id, today) - mixOfDay(b.id, today),
      );
    const dueCards = cards
      .filter((c) => isParaphraseCard(c) && isDue(c.dueAt, now))
      // Never reviewed first, the latest first; then the ones not seen for longest, so a card
      // only comes back after the others have had their turn.
      .sort((a, b) =>
        a.lastReviewedAt && b.lastReviewedAt
          ? Date.parse(a.lastReviewedAt) - Date.parse(b.lastReviewedAt)
          : Number(Boolean(a.lastReviewedAt)) - Number(Boolean(b.lastReviewedAt)) ||
            Date.parse(b.createdAt) - Date.parse(a.createdAt),
      );
    return { dueRedo, dueCards };
  }, [mistakes, cards, now]);

  return {
    state,
    error,
    mistakes,
    cards,
    now,
    ...derived,
    reload,
    refreshNow,
    add,
    update,
    remove,
    recordRedo,
    addCard,
    patchCard,
    removeCard,
    refineCards,
    prepareCards,
    mergeCards,
  };
}

const VIETNAMESE = /[ăâđêôơưàáảãạèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵ]/i;

/** A real paraphrase pair (both sides English), not a vocabulary card. */
export function isParaphraseCard(c: IeltsParaphraseCard): boolean {
  return !c.flashcardId && !VIETNAMESE.test(c.front) && !VIETNAMESE.test(c.back);
}
