import { isListeningPartComplete } from "@/lib/listening-progress";
import { isPartComplete as isReadingPartComplete } from "@/lib/reading-progress";

const READING_PARTS = [1, 2, 3] as const;
const LISTENING_PARTS = [1, 2, 3, 4] as const;

function countNewlyAnsweredQuestions(
  previous: Record<number, string>,
  next: Record<number, string>,
): number {
  let n = 0;
  for (const [key, value] of Object.entries(next)) {
    const qNum = Number(key);
    if (!Number.isFinite(qNum) || (value ?? "").trim() === "") continue;
    if ((previous[qNum] ?? "").trim() === "") n += 1;
  }
  return n;
}

/** +N toward daily reading when newly filled blanks appear (any passage/range). */
export function syncReadingDailyQuestionCounter(
  previous: Record<number, string>,
  next: Record<number, string>,
): Promise<{ value: number; completed: boolean } | null> {
  const delta = countNewlyAnsweredQuestions(previous, next);
  if (delta <= 0) return Promise.resolve(null);
  return import("@/components/daily-tasks/daily-tasks-auto-detect").then(
    ({ addIeltsReadingQuestionCounter }) =>
      addIeltsReadingQuestionCounter(delta),
  );
}

/** True when at least one Reading passage (Part 1–3) has every answer filled. */
export function isAnyReadingPartComplete(answers: Record<number, string>): boolean {
  return READING_PARTS.some((part) => isReadingPartComplete(answers, part));
}

/** Sync daily reading counter from newly answered questions. */
export function markReadingPartDailyTaskIfComplete(
  previous: Record<number, string>,
  next: Record<number, string>,
): boolean {
  void syncReadingDailyQuestionCounter(previous, next);
  return false;
}

/** +N toward daily listening when newly filled blanks appear (any part/range). */
export function syncListeningDailyQuestionCounter(
  previous: Record<number, string>,
  next: Record<number, string>,
): Promise<{ value: number; completed: boolean } | null> {
  const delta = countNewlyAnsweredQuestions(previous, next);
  if (delta <= 0) return Promise.resolve(null);
  return import("@/components/daily-tasks/daily-tasks-auto-detect").then(
    ({ addIeltsListeningQuestionCounter }) =>
      addIeltsListeningQuestionCounter(delta),
  );
}

/** Sync daily listening counter from newly answered questions. */
export function markListeningPartDailyTaskIfComplete(
  previous: Record<number, string>,
  next: Record<number, string>,
): boolean {
  void syncListeningDailyQuestionCounter(previous, next);
  return false;
}

/** True when all three passages (Q1–40) have every blank filled. */
export function isReadingTestComplete(answers: Record<number, string>): boolean {
  return READING_PARTS.every((part) => isReadingPartComplete(answers, part));
}

/** @deprecated Prefer {@link markReadingPartDailyTaskIfComplete} */
export const markReadingTestDailyTaskIfComplete = markReadingPartDailyTaskIfComplete;

/** True when at least one Listening part (Q1–10 … Q31–40) is fully answered. */
export function isAnyListeningPartComplete(
  answers: Record<number, string>,
  setId: string,
  testId: string,
): boolean {
  if (!setId || !testId) return false;
  return LISTENING_PARTS.some((part) =>
    isListeningPartComplete(answers, setId, testId, part),
  );
}

/** True when all four parts (Q1–40) have every blank filled. */
export function isListeningTestComplete(
  answers: Record<number, string>,
  setId: string,
  testId: string,
): boolean {
  if (!setId || !testId) return false;
  return LISTENING_PARTS.every((part) =>
    isListeningPartComplete(answers, setId, testId, part),
  );
}

/** @deprecated Prefer {@link markListeningPartDailyTaskIfComplete} */
export const markListeningTestDailyTaskIfComplete = markListeningPartDailyTaskIfComplete;
