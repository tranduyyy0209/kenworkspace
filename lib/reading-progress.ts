import { authFetch } from "@/lib/auth-context";
import {
  countAnsweredQuestions,
  countCompletedParts,
  getIeltsExamHubStatus,
  ieltsExamHubBadgeClass,
  ieltsExamHubRowClass,
  parseStoredAnswers,
  serializeAnswers,
  type IeltsExamHubStatus,
  type IeltsExamProgressEntry,
} from "@/lib/ielts-exam-progress-shared";
import { getNormalizedAnswer } from "@/lib/ielts-utils";
import { rawScoreToBand } from "@/lib/listening-utils";

export { parseStoredAnswers };

export const READING_PART_STARTS = [1, 14, 27] as const;
export const READING_PART_COUNTS = [13, 13, 14] as const;
export const READING_PART_COUNT = 3;
export const READING_TOTAL_QUESTIONS = 40;

export type ReadingProgressEntry = IeltsExamProgressEntry & {
  currentPart: 1 | 2 | 3;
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
): number {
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
): { correctCount: number; totalCount: number; band: number | null } {
  const totalCount = Object.keys(correctAnswers).length;
  const correctCount = computeReadingCorrectCount(answers, correctAnswers);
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
  correctCount?: number;
  totalCount?: number;
  band?: number | null;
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
        submitted: Boolean(input.submitted),
        correctCount: input.correctCount,
        totalCount: input.totalCount,
        band: input.band,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
