import { isListeningPartComplete } from "@/lib/listening-progress";

/** Mark "IELTS Listening (1 Part)" when any section has all blanks filled. */
export function markListeningPartDailyTaskIfComplete(
  answers: Record<number, string>,
  setId: string,
  testId: string,
): boolean {
  if (!setId || !testId) return false;
  const anyPartComplete = ([1, 2, 3, 4] as const).some((part) =>
    isListeningPartComplete(answers, setId, testId, part),
  );
  if (!anyPartComplete) return false;
  void import("@/components/daily-tasks/daily-tasks-auto-detect").then(({ markDailyTask }) =>
    markDailyTask("ielts_listening_part"),
  );
  return true;
}
