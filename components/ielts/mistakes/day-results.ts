import { dailyTaskLocalDate } from "@/lib/daily-task-date";

/** What was already answered today, so a session left halfway goes on counting from there. */
export type DayResults<T> = { right: number; missed: T[] };

export const NOTHING_BEFORE: DayResults<never> = { right: 0, missed: [] };

export function countBefore(before: DayResults<unknown>): number {
  return before.right + before.missed.length;
}

export function dayResults<T>(
  items: T[],
  now: number,
  answeredAt: (item: T) => string | null,
  wasRight: (item: T) => boolean,
): DayResults<T> {
  const day = dailyTaskLocalDate(new Date(now));
  const done = items
    .map((item) => ({ item, at: answeredAt(item) }))
    .filter(({ at }) => at != null && dailyTaskLocalDate(new Date(at)) === day)
    .sort((a, b) => Date.parse(a.at!) - Date.parse(b.at!))
    .map(({ item }) => item);
  const missed = done.filter((item) => !wasRight(item));
  return { right: done.length - missed.length, missed };
}
