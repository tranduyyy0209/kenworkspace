/** Sidebar progress (numbers only — units live in the task title if needed). */
export function formatDailyTaskCounter(
  _taskId: string,
  value: number,
  target: number,
  _isVi: boolean,
  _counters?: Record<string, number>,
): string {
  return `${value}/${target}`;
}
