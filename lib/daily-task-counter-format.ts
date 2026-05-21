import {
  ENGOO_CALL_TARGET_SECONDS,
  ENGOO_CALL_TASK_ID,
} from "@/lib/daily-engoo-call";
import {
  IELTS_WATCH_TARGET_SECONDS,
  IELTS_WATCH_TASK_ID,
} from "@/lib/daily-ielts-watch";

/** Sidebar counter label (e.g. 32/50 words or 42/60 min). */
export function formatDailyTaskCounter(
  taskId: string,
  value: number,
  target: number,
  isVi: boolean,
): string {
  if (taskId === ENGOO_CALL_TASK_ID) {
    const mins = Math.min(
      Math.floor(value / 60),
      Math.ceil(ENGOO_CALL_TARGET_SECONDS / 60),
    );
    const targetMins = Math.ceil(ENGOO_CALL_TARGET_SECONDS / 60);
    return isVi ? `${mins}/${targetMins} phút gọi AI` : `${mins}/${targetMins} min AI call`;
  }
  if (taskId === IELTS_WATCH_TASK_ID) {
    const mins = Math.min(Math.floor(value / 60), Math.ceil(IELTS_WATCH_TARGET_SECONDS / 60));
    const targetMins = Math.ceil(IELTS_WATCH_TARGET_SECONDS / 60);
    return isVi ? `${mins}/${targetMins} phút` : `${mins}/${targetMins} min`;
  }
  if (taskId === "diary_write") {
    return isVi ? `${value}/${target} từ` : `${value}/${target} words`;
  }
  if (taskId === "read_guardian") {
    return isVi ? `${value}/${target} bài` : `${value}/${target} articles`;
  }
  return `${value}/${target}`;
}
