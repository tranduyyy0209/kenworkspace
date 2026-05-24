/** Daily News — read one Engoo article per day. */
export const ENGOO_READ_TASK_ID = "read_engoo";
export const ENGOO_READ_COUNTER_KEY = "engoo_read";
export const ENGOO_READ_TARGET_ARTICLES = 1;

/** Engoo lesson ids that may use the optional reading tutor panel (not the daily read counter). */
export function isDailyNewsEngooCallMasterId(
  masterId: string | null | undefined,
): boolean {
  const id = masterId?.trim() ?? "";
  if (!id) return false;
  if (id.startsWith("guardian-read-") || id.startsWith("hbr-read-")) {
    return false;
  }
  return true;
}
