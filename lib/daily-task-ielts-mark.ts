import { isListeningPartComplete } from "@/lib/listening-progress";
import { isPartComplete as isReadingPartComplete } from "@/lib/reading-progress";

function markIeltsDailyTask(
  taskId: "ielts_listening_part" | "ielts_reading_passage",
): void {
  void import("@/components/daily-tasks/daily-tasks-auto-detect").then(({ markDailyTask }) =>
    markDailyTask(taskId),
  );
}

const READING_PARTS = [1, 2, 3] as const;
const LISTENING_PARTS = [1, 2, 3, 4] as const;

/** True when at least one Reading passage (Part 1–3) has every answer filled. */
export function isAnyReadingPartComplete(answers: Record<number, string>): boolean {
  return READING_PARTS.some((part) => isReadingPartComplete(answers, part));
}

/** Mark daily reading when any single passage is fully answered (autosave or submit). */
export function markReadingPartDailyTaskIfComplete(
  answers: Record<number, string>,
): boolean {
  if (!isAnyReadingPartComplete(answers)) return false;
  markIeltsDailyTask("ielts_reading_passage");
  return true;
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

/** Mark daily listening when any single part is fully answered (autosave or submit). */
export function markListeningPartDailyTaskIfComplete(
  answers: Record<number, string>,
  setId: string,
  testId: string,
): boolean {
  if (!isAnyListeningPartComplete(answers, setId, testId)) return false;
  markIeltsDailyTask("ielts_listening_part");
  return true;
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
