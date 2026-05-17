/** Playlist folder names that count toward the daily IELTS watch task. */
export function isIeltsWatchFolder(folderName: string | null | undefined): boolean {
  const n = (folderName ?? "").trim().toLowerCase();
  return n === "ielts" || n === "ielts lessons" || n.startsWith("ielts ");
}

export const IELTS_WATCH_TASK_ID = "ielts_watch";
export const IELTS_WATCH_COUNTER_KEY = "ielts_watch_sec";
/** 60 minutes of play time (pause does not count). */
export const IELTS_WATCH_TARGET_SECONDS = 60 * 60;
export const IELTS_WATCH_TICK_SECONDS = 30;
