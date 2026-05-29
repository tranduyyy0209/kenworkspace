export type CalendarSeriesEvent = {
  id: string;
  title: string;
  startTime?: string;
  endTime?: string;
  color: string;
  recurrenceGroupId?: string;
};

export function newRecurrenceGroupId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `rec_${crypto.randomUUID()}`;
  }
  return `rec_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function seriesSignature(
  ev: Pick<CalendarSeriesEvent, "title" | "startTime" | "endTime" | "color">,
): string {
  return [ev.title.trim(), ev.startTime ?? "", ev.endTime ?? "", ev.color].join("\0");
}

/** All events in the same recurring series (group id or legacy signature match). */
export function findSeriesSiblingIds(
  ev: CalendarSeriesEvent,
  all: CalendarSeriesEvent[],
): string[] {
  if (ev.recurrenceGroupId) {
    return all
      .filter((e) => e.recurrenceGroupId === ev.recurrenceGroupId)
      .map((e) => e.id);
  }
  const sig = seriesSignature(ev);
  const ids = all.filter((e) => seriesSignature(e) === sig).map((e) => e.id);
  return ids.length > 0 ? ids : [ev.id];
}
