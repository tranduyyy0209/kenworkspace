/** Client-only study state: user sentences + daily production log. */

const SENTENCES_KEY = "flashcard_user_sentences_v1";
const DAILY_KEY_PREFIX = "flashcard_daily_production_v1";
const SENTENCE_FEEDBACK_KEY = "flashcard_sentence_feedback_v1";

export const FLASHCARD_MAX_ACTIVE_PER_SET = 5;
/** @deprecated UI no longer enforces a daily target */
export const FLASHCARD_DAILY_TARGET = 3;
/** Minimum trimmed length for a sentence to count as production. */
export const FLASHCARD_MIN_SENTENCE_LEN = 8;

function todayKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function dailyStorageKey(): string {
  return `${DAILY_KEY_PREFIX}_${todayKey()}`;
}

type DailyProduction = {
  usedCardIds: string[];
  recallCardIds: string[];
  mcDoneCardIds: string[];
  reverseDoneCardIds: string[];
  gapDoneCardIds: string[];
  dailyReviewDone: boolean;
};

type SentenceFeedback = {
  status?: "good" | "minor" | "wrong";
  headline?: string;
  spelling?: string;
  grammar?: string;
  tip?: string;
  /** @deprecated */
  feedback?: string;
  overallOk: boolean;
  corrected: string;
  checkedAt: string;
};

function readDaily(): DailyProduction {
  if (typeof window === "undefined") {
    return {
      usedCardIds: [],
      recallCardIds: [],
      mcDoneCardIds: [],
      reverseDoneCardIds: [],
      gapDoneCardIds: [],
      dailyReviewDone: false,
    };
  }
  try {
    const raw = localStorage.getItem(dailyStorageKey());
    if (!raw) {
      return {
        usedCardIds: [],
        recallCardIds: [],
        mcDoneCardIds: [],
        reverseDoneCardIds: [],
        gapDoneCardIds: [],
        dailyReviewDone: false,
      };
    }
    const parsed = JSON.parse(raw) as Partial<DailyProduction>;
    return {
      usedCardIds: Array.isArray(parsed.usedCardIds)
        ? parsed.usedCardIds.filter((x) => typeof x === "string")
        : [],
      recallCardIds: Array.isArray(parsed.recallCardIds)
        ? parsed.recallCardIds.filter((x) => typeof x === "string")
        : [],
      mcDoneCardIds: Array.isArray(parsed.mcDoneCardIds)
        ? parsed.mcDoneCardIds.filter((x) => typeof x === "string")
        : [],
      reverseDoneCardIds: Array.isArray(parsed.reverseDoneCardIds)
        ? parsed.reverseDoneCardIds.filter((x) => typeof x === "string")
        : [],
      gapDoneCardIds: Array.isArray(parsed.gapDoneCardIds)
        ? parsed.gapDoneCardIds.filter((x) => typeof x === "string")
        : [],
      dailyReviewDone: parsed.dailyReviewDone === true,
    };
  } catch {
    return {
      usedCardIds: [],
      recallCardIds: [],
      mcDoneCardIds: [],
      reverseDoneCardIds: [],
      gapDoneCardIds: [],
      dailyReviewDone: false,
    };
  }
}

function writeDaily(data: DailyProduction): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(dailyStorageKey(), JSON.stringify(data));
}

function readSentences(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(SENTENCES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string") out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function writeSentences(map: Record<string, string>): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(SENTENCES_KEY, JSON.stringify(map));
}

export function getUserSentence(cardId: string): string {
  return readSentences()[cardId] ?? "";
}

export function setUserSentence(cardId: string, text: string): void {
  const map = readSentences();
  const trimmed = text.trim();
  if (!trimmed) {
    delete map[cardId];
  } else {
    map[cardId] = trimmed;
  }
  writeSentences(map);
}

export function isCardUsedToday(cardId: string): boolean {
  const d = readDaily();
  return d.usedCardIds.includes(cardId);
}

export function wasRecallCorrectToday(cardId: string): boolean {
  return readDaily().recallCardIds.includes(cardId);
}

/** Sentence production or self-reported recall counts toward daily target. */
function dispatchDailyUpdated() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("flashcard-daily-updated"));
  }
}

export function markCardProductionToday(
  cardId: string,
  kind: "sentence" | "recall" | "mc" | "reverse" | "gap",
): void {
  const d = readDaily();
  if (!d.usedCardIds.includes(cardId)) {
    d.usedCardIds = [...d.usedCardIds, cardId];
  }
  if (kind === "recall" && !d.recallCardIds.includes(cardId)) {
    d.recallCardIds = [...d.recallCardIds, cardId];
  }
  if (kind === "mc" && !d.mcDoneCardIds.includes(cardId)) {
    d.mcDoneCardIds = [...d.mcDoneCardIds, cardId];
  }
  if (kind === "reverse" && !d.reverseDoneCardIds.includes(cardId)) {
    d.reverseDoneCardIds = [...d.reverseDoneCardIds, cardId];
  }
  if (kind === "gap" && !d.gapDoneCardIds.includes(cardId)) {
    d.gapDoneCardIds = [...d.gapDoneCardIds, cardId];
  }
  writeDaily(d);
  dispatchDailyUpdated();
}

export function markDailyReviewComplete(): void {
  const d = readDaily();
  d.dailyReviewDone = true;
  writeDaily(d);
  dispatchDailyUpdated();
}

export function resetDailyReviewDone(): void {
  const d = readDaily();
  d.dailyReviewDone = false;
  writeDaily(d);
  dispatchDailyUpdated();
}

export function isDailyReviewDone(): boolean {
  return readDaily().dailyReviewDone;
}

export function getDailyQuizProgress(cardIds: string[]): {
  mc: number;
  reverse: number;
  gap: number;
  total: number;
} {
  const d = readDaily();
  const inSet = new Set(cardIds);
  const total = cardIds.length;
  const mc = d.mcDoneCardIds.filter((id) => inSet.has(id)).length;
  const reverse = d.reverseDoneCardIds.filter((id) => inSet.has(id)).length;
  const gap = d.gapDoneCardIds.filter((id) => inSet.has(id)).length;
  return { mc, reverse, gap, total };
}

export function getSentenceFeedback(cardId: string): SentenceFeedback | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(SENTENCE_FEEDBACK_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, SentenceFeedback>;
    return map[cardId] ?? null;
  } catch {
    return null;
  }
}

export function setSentenceFeedback(
  cardId: string,
  fb: Omit<SentenceFeedback, "checkedAt">,
): void {
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem(SENTENCE_FEEDBACK_KEY);
    const map = raw
      ? (JSON.parse(raw) as Record<string, SentenceFeedback>)
      : {};
    map[cardId] = { ...fb, checkedAt: new Date().toISOString() };
    localStorage.setItem(SENTENCE_FEEDBACK_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

export function countProductionToday(activeCardIds: string[]): number {
  const d = readDaily();
  const active = new Set(activeCardIds);
  return d.usedCardIds.filter((id) => active.has(id)).length;
}

export function sentenceCountsAsProduction(text: string): boolean {
  return text.trim().length >= FLASHCARD_MIN_SENTENCE_LEN;
}
