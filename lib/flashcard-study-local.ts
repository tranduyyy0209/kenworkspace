/** Client-only study state: user sentences + daily production log. */

import { dailyTaskLocalDate } from "@/lib/daily-task-date";
const DAILY_KEY_PREFIX = "flashcard_daily_production_v1";
/** Minimum trimmed length for a sentence to count as production. */
const FLASHCARD_MIN_SENTENCE_LEN = 8;

function todayKey(): string {
  return dailyTaskLocalDate();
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

export function isCardUsedToday(cardId: string): boolean {
  const d = readDaily();
  return d.usedCardIds.includes(cardId);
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

export function sentenceCountsAsProduction(text: string): boolean {
  return text.trim().length >= FLASHCARD_MIN_SENTENCE_LEN;
}
