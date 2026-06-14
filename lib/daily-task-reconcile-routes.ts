/** Routes where counter reconciliation should run (feature-owned sync). */
const DAILY_RECONCILE_PREFIXES = [
  "/ielts-writing",
  "/chess",
  "/videos",
] as const;

export function pathNeedsDailyCounterReconcile(pathname: string): boolean {
  const path = pathname.split("?")[0] ?? "";
  return DAILY_RECONCILE_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}
