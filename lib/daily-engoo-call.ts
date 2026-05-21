/** Daily News reading tutor (Call AI) time target. */
export const ENGOO_CALL_TASK_ID = "read_engoo";
export const ENGOO_CALL_COUNTER_KEY = "engoo_call_sec";
/** 5 minutes of active tutor call per day. */
export const ENGOO_CALL_TARGET_SECONDS = 5 * 60;
export const ENGOO_CALL_TICK_SECONDS = 30;

/** Only Daily News Engoo lessons — not Guardian/HBR reader tutor ids. */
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
