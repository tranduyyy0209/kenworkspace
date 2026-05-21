/** Today's completion vs streak minimum (threshold % from server). */

export type DailyDayProgress = {
  progressPct: number;
  dayComplete: boolean;
  allTasksDone: boolean;
  minRequired: number;
  /** Tasks still needed to hit streak threshold. */
  remainingForDay: number;
  /** Incomplete leaf task rows (sidebar uses top-level count instead). */
  remainingTasks: number;
};

export function getDailyDayProgress(
  doneCount: number,
  total: number,
  minRequired: number,
): DailyDayProgress {
  const safeTotal = Math.max(0, total);
  const safeMin = Math.max(1, Math.min(minRequired, safeTotal || minRequired));
  const progressPct =
    safeTotal > 0 ? Math.round((doneCount / safeTotal) * 100) : 0;
  const dayComplete = safeTotal > 0 && doneCount >= safeMin;
  const allTasksDone = safeTotal > 0 && doneCount >= safeTotal;

  return {
    progressPct,
    dayComplete,
    allTasksDone,
    minRequired: safeMin,
    remainingForDay: Math.max(0, safeMin - doneCount),
    remainingTasks: Math.max(0, safeTotal - doneCount),
  };
}
