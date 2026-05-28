import { isListeningPartComplete } from "@/lib/listening-progress";
import { isPartComplete as isReadingPartComplete } from "@/lib/reading-progress";

function markIeltsDailyTask(taskId: "ielts_listening_part" | "ielts_reading_passage"): void {
  void import("@/components/daily-tasks/daily-tasks-auto-detect").then(({ markDailyTask }) =>
    markDailyTask(taskId),
  );
}

/** True when all four parts (Q1–40) have every blank filled. */
export function isListeningTestComplete(
  answers: Record<number, string>,
  setId: string,
  testId: string,
): boolean {
  if (!setId || !testId) return false;
  return ([1, 2, 3, 4] as const).every((part) =>
    isListeningPartComplete(answers, setId, testId, part),
  );
}

/** Mark daily listening only after a full test (all 40 answers), typically on submit. */
export function markListeningTestDailyTaskIfComplete(
  answers: Record<number, string>,
  setId: string,
  testId: string,
): boolean {
  if (!isListeningTestComplete(answers, setId, testId)) return false;
  markIeltsDailyTask("ielts_listening_part");
  return true;
}

/** @deprecated Use {@link markListeningTestDailyTaskIfComplete} */
export const markListeningPartDailyTaskIfComplete = markListeningTestDailyTaskIfComplete;

/** True when all three passages (Q1–40) have every blank filled. */
export function isReadingTestComplete(answers: Record<number, string>): boolean {
  return ([1, 2, 3] as const).every((part) => isReadingPartComplete(answers, part));
}

/** Mark daily reading only after a full test (all 40 answers), typically on submit. */
export function markReadingTestDailyTaskIfComplete(
  answers: Record<number, string>,
): boolean {
  if (!isReadingTestComplete(answers)) return false;
  markIeltsDailyTask("ielts_reading_passage");
  return true;
}
