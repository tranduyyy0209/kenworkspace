import { authFetch } from "@/lib/auth-context";
import type { Highlight } from "@/components/ielts";
import {
  countAnsweredQuestions,
  countCompletedParts,
  getIeltsExamHubStatus,
  ieltsExamHubBadgeClass,
  ieltsExamHubRowClass,
  parseHighlights,
  parseStoredAnswers,
  serializeAnswers,
  type IeltsExamHubStatus,
  type IeltsExamProgressEntry,
} from "@/lib/ielts-exam-progress-shared";
import { getNormalizedAnswer } from "@/lib/ielts-utils";
import {
  computeListeningCorrectCount,
  type ChooseTwoPair,
} from "@/lib/listening-choose-two-score";
import { rawScoreToBand } from "@/lib/listening-utils";
import type { StoredReadingExplanationEntry } from "@/lib/reading-progress-review";
import type { ReadingAnswer } from "@/lib/reading-data";

export { parseStoredAnswers, parseHighlights };

export const READING_PART_STARTS = [1, 14, 27] as const;
export const READING_PART_COUNTS = [13, 13, 14] as const;
export const READING_PART_COUNT = 3;
export const READING_TOTAL_QUESTIONS = 40;

export type ReadingProgressEntry = IeltsExamProgressEntry & {
  currentPart: 1 | 2 | 3;
  explanationsByQuestion?: Record<number, StoredReadingExplanationEntry>;
  correctAnswers?: Record<number, ReadingAnswer>;
  timeTakenSeconds?: number | null;
};

export type { IeltsExamHubStatus as ReadingHubStatus };

export {
  getIeltsExamHubStatus as getReadingHubStatus,
  ieltsExamHubRowClass as readingHubRowClass,
  ieltsExamHubBadgeClass as readingHubBadgeClass,
};

export function isPartComplete(
  answers: Record<number, string>,
  part: 1 | 2 | 3,
): boolean {
  const start = READING_PART_STARTS[part - 1];
  const count = READING_PART_COUNTS[part - 1];
  return Array.from({ length: count }, (_, i) => start + i).every(
    (q) => (answers[q] ?? "").trim() !== "",
  );
}

export function computePartsCompletedBitmask(
  answers: Record<number, string>,
): number {
  let mask = 0;
  for (const part of [1, 2, 3] as const) {
    if (isPartComplete(answers, part)) {
      mask |= 1 << (part - 1);
    }
  }
  return mask;
}

export function countReadingCompletedParts(mask: number): number {
  return countCompletedParts(mask, READING_PART_COUNT);
}

export { countAnsweredQuestions };

export function computeReadingCorrectCount(
  answers: Record<number, string>,
  correctAnswers: Record<number, string | string[]>,
  chooseTwoPairs?: ChooseTwoPair[],
): number {
  if (chooseTwoPairs?.length) {
    return computeListeningCorrectCount(
      answers,
      correctAnswers,
      chooseTwoPairs,
    );
  }
  return Object.keys(correctAnswers).filter((key) => {
    const qNum = Number(key);
    const user = getNormalizedAnswer(answers[qNum] ?? "");
    const expected = correctAnswers[qNum];
    if (expected === undefined) return false;
    if (Array.isArray(expected)) {
      return expected.some((e) => getNormalizedAnswer(e) === user);
    }
    return getNormalizedAnswer(expected) === user;
  }).length;
}

export function computeBandFromAnswers(
  answers: Record<number, string>,
  correctAnswers: Record<number, string | string[]>,
  chooseTwoPairs?: ChooseTwoPair[],
): { correctCount: number; totalCount: number; band: number | null } {
  const totalCount = Object.keys(correctAnswers).length;
  const correctCount = computeReadingCorrectCount(
    answers,
    correctAnswers,
    chooseTwoPairs,
  );
  return {
    correctCount,
    totalCount,
    band: rawScoreToBand(correctCount),
  };
}

export async function getReadingProgressList(): Promise<ReadingProgressEntry[]> {
  try {
    const res = await authFetch("/api/reading/progress");
    if (!res.ok) return [];
    const data = await res.json();
    if (!Array.isArray(data)) return [];
    return data as ReadingProgressEntry[];
  } catch {
    return [];
  }
}

export async function getReadingProgressMap(): Promise<
  Map<string, ReadingProgressEntry>
> {
  const list = await getReadingProgressList();
  const map = new Map<string, ReadingProgressEntry>();
  for (const row of list) {
    map.set(`${row.setId}:${row.testId}`, row);
  }
  return map;
}

export type UpsertReadingProgressInput = {
  setId: string;
  testId: string;
  answers: Record<number, string>;
  currentPart: 1 | 2 | 3;
  submitted?: boolean;
  retake?: boolean;
  sectionKey?: string | null;
  correctCount?: number;
  totalCount?: number;
  band?: number | null;
  highlights?: Highlight[];
  explanationsByQuestion?: Record<number, StoredReadingExplanationEntry>;
  correctAnswers?: Record<number, ReadingAnswer>;
  timeTakenSeconds?: number | null;
};

export async function upsertReadingProgress(
  input: UpsertReadingProgressInput,
): Promise<boolean> {
  try {
    const res = await authFetch("/api/reading/progress", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        setId: input.setId,
        testId: input.testId,
        answers: serializeAnswers(input.answers),
        currentPart: input.currentPart,
        submitted: input.submitted,
        retake: Boolean(input.retake),
        sectionKey: input.sectionKey ?? undefined,
        correctCount: input.correctCount,
        totalCount: input.totalCount,
        band: input.band,
        ...(input.highlights ? { highlights: input.highlights } : {}),
        ...(input.explanationsByQuestion
          ? { explanationsByQuestion: input.explanationsByQuestion }
          : {}),
        ...(input.correctAnswers ? { correctAnswers: input.correctAnswers } : {}),
        ...(input.timeTakenSeconds !== undefined
          ? { timeTakenSeconds: input.timeTakenSeconds }
          : {}),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// ─── Public sharing (read/write via ?author= — no login) ──

export type PublicReadingListItem = {
  username: string;
  setId: string;
  testId: string;
  partsCompleted: number;
  submittedAt: string | null;
  highlightCount: number;
  updatedAt: string;
};

export type PublicReadingDetail = {
  username: string;
  setId: string;
  testId: string;
  answers: Record<number, string>;
  currentPart: 1 | 2 | 3;
  submittedAt: string | null;
  highlights: Highlight[];
  isOwner: boolean;
  explanationsByQuestion?: Record<number, StoredReadingExplanationEntry>;
  correctAnswers?: Record<number, ReadingAnswer>;
  timeTakenSeconds?: number | null;
};

export async function getPublicReadingList(): Promise<PublicReadingListItem[]> {
  try {
    const res = await fetch("/api/reading/public", { cache: "no-store" });
    if (!res.ok) return [];
    const data = await res.json();
    if (!Array.isArray(data)) return [];
    return data.filter(
      (r): r is PublicReadingListItem =>
        r != null &&
        typeof r === "object" &&
        typeof (r as PublicReadingListItem).username === "string" &&
        typeof (r as PublicReadingListItem).setId === "string" &&
        typeof (r as PublicReadingListItem).testId === "string",
    );
  } catch {
    return [];
  }
}

export async function getPublicReading(
  username: string,
  setId: string,
  testId: string,
): Promise<PublicReadingDetail | null> {
  try {
    const q = new URLSearchParams({ username, setId, testId });
    const res = await fetch(`/api/reading/public?${q}`, { cache: "no-store" });
    if (!res.ok) return null;
    const row = await res.json();
    if (!row || typeof row !== "object") return null;
    const r = row as Record<string, unknown>;
    const part = Number(r.currentPart);
    return {
      username: String(r.username ?? ""),
      setId: String(r.setId ?? ""),
      testId: String(r.testId ?? ""),
      answers: parseStoredAnswers(
        (r.answers as Record<string, string> | null) ?? {},
      ),
      currentPart: (part >= 1 && part <= 3 ? part : 1) as 1 | 2 | 3,
      submittedAt: typeof r.submittedAt === "string" ? r.submittedAt : null,
      highlights: parseHighlights(r.highlights),
      isOwner: Boolean(r.isOwner),
      ...(r.explanationsByQuestion &&
      typeof r.explanationsByQuestion === "object" &&
      !Array.isArray(r.explanationsByQuestion)
        ? {
            explanationsByQuestion: r.explanationsByQuestion as Record<
              number,
              StoredReadingExplanationEntry
            >,
          }
        : {}),
      ...(r.correctAnswers &&
      typeof r.correctAnswers === "object" &&
      !Array.isArray(r.correctAnswers)
        ? {
            correctAnswers: r.correctAnswers as Record<number, ReadingAnswer>,
          }
        : {}),
      ...(typeof r.timeTakenSeconds === "number"
        ? { timeTakenSeconds: r.timeTakenSeconds }
        : {}),
    };
  } catch {
    return null;
  }
}

export type UpsertPublicReadingInput = {
  username: string;
  setId: string;
  testId: string;
  answers?: Record<number, string>;
  currentPart?: 1 | 2 | 3;
  submitted?: boolean;
  correctCount?: number;
  totalCount?: number;
  band?: number | null;
  highlights?: Highlight[];
  explanationsByQuestion?: Record<number, StoredReadingExplanationEntry>;
  correctAnswers?: Record<number, ReadingAnswer>;
  timeTakenSeconds?: number | null;
};

export async function upsertPublicReading(
  input: UpsertPublicReadingInput,
): Promise<boolean> {
  try {
    const res = await fetch("/api/reading/public", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: input.username,
        setId: input.setId,
        testId: input.testId,
        ...(input.answers ? { answers: serializeAnswers(input.answers) } : {}),
        ...(input.currentPart ? { currentPart: input.currentPart } : {}),
        ...(input.submitted !== undefined ? { submitted: input.submitted } : {}),
        ...(input.correctCount !== undefined
          ? { correctCount: input.correctCount }
          : {}),
        ...(input.totalCount !== undefined
          ? { totalCount: input.totalCount }
          : {}),
        ...(input.band !== undefined ? { band: input.band } : {}),
        ...(input.highlights ? { highlights: input.highlights } : {}),
        ...(input.explanationsByQuestion
          ? { explanationsByQuestion: input.explanationsByQuestion }
          : {}),
        ...(input.correctAnswers ? { correctAnswers: input.correctAnswers } : {}),
        ...(input.timeTakenSeconds !== undefined
          ? { timeTakenSeconds: input.timeTakenSeconds }
          : {}),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** @deprecated use upsertPublicReading */
export async function upsertPublicReadingHighlights(input: {
  username: string;
  setId: string;
  testId: string;
  highlights: Highlight[];
}): Promise<boolean> {
  return upsertPublicReading(input);
}
