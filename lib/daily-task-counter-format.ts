import {
  ENGOO_READ_TARGET_ARTICLES,
  ENGOO_READ_TASK_ID,
} from "@/lib/daily-engoo-read";
import {
  IELTS_WRITING_DAILY_TARGET_WORDS,
  IELTS_WRITING_DAILY_TASK_ID,
} from "@/lib/daily-ielts-writing-task";

/** Sidebar counter label (e.g. 32/50 words or 42/60 min). */
export function formatDailyTaskCounter(
  taskId: string,
  value: number,
  target: number,
  isVi: boolean,
): string {
  if (taskId === ENGOO_READ_TASK_ID) {
    const goal = target > 0 ? target : ENGOO_READ_TARGET_ARTICLES;
    const n = Math.min(value, goal);
    return isVi ? `${n}/${goal} bài` : `${n}/${goal} article${goal === 1 ? "" : "s"}`;
  }
  if (taskId === "vocab_10") {
    return isVi
      ? `${value}/${target} từ với AI`
      : `${value}/${target} words with AI`;
  }
  if (taskId === IELTS_WRITING_DAILY_TASK_ID) {
    const goal =
      target > IELTS_WRITING_DAILY_TARGET_WORDS
        ? IELTS_WRITING_DAILY_TARGET_WORDS
        : target;
    const words = Math.min(value, goal);
    return isVi ? `${words}/${goal} từ` : `${words}/${goal} words`;
  }
  if (taskId === "diary_write") {
    return isVi ? `${value}/${target} từ` : `${value}/${target} words`;
  }
  if (taskId === "read_guardian") {
    return isVi ? `${value}/${target} bài` : `${value}/${target} articles`;
  }
  return `${value}/${target}`;
}
