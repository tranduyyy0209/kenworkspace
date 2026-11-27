import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  RecurrenceRule,
  StoredRecurrenceException,
  StoredRecurrenceRule,
} from "@/lib/calendar/recurrence-types";
import { addDaysYmd, compareYmd } from "@/lib/calendar/recurrence-dates";
import { newRecurrenceGroupId } from "@/lib/calendar-recurrence";

type RuleRow = {
  series_id: string;
  user_id: string;
  title: string;
  start_time: string | null;
  end_time: string | null;
  note: string | null;
  color: string;
  duration_days: number;
  freq: "DAILY" | "WEEKLY" | "MONTHLY";
  interval_count: number;
  byweekday: number[] | null;
  dtstart_date: string;
  until_date: string | null;
  occurrence_count: number | null;
};

type ExceptionRow = {
  series_id: string;
  occurrence_date: string;
  kind: "cancelled" | "modified";
  title: string | null;
  date: string | null;
  end_date: string | null;
  start_time: string | null;
  end_time: string | null;
  note: string | null;
  color: string | null;
};

const RULE_SELECT =
  "series_id,user_id,title,start_time,end_time,note,color,duration_days,freq,interval_count,byweekday,dtstart_date,until_date,occurrence_count";
const EXCEPTION_SELECT =
  "series_id,occurrence_date,kind,title,date,end_date,start_time,end_time,note,color";

function ruleFromRow(r: RuleRow): StoredRecurrenceRule {
  return {
    seriesId: r.series_id,
    title: r.title,
    startTime: r.start_time ?? undefined,
    endTime: r.end_time ?? undefined,
    note: r.note ?? undefined,
    color: r.color,
    durationDays: r.duration_days,
    freq: r.freq,
    interval: r.interval_count,
    byweekday: r.byweekday ?? undefined,
    dtstart: r.dtstart_date,
    until: r.until_date ?? undefined,
    count: r.occurrence_count ?? undefined,
  };
}

function exceptionFromRow(r: ExceptionRow): StoredRecurrenceException {
  return {
    seriesId: r.series_id,
    occurrenceDate: r.occurrence_date,
    kind: r.kind,
    title: r.title ?? undefined,
    date: r.date ?? undefined,
    endDate: r.end_date ?? undefined,
    startTime: r.start_time ?? undefined,
    endTime: r.end_time ?? undefined,
    note: r.note ?? undefined,
    color: r.color ?? undefined,
  };
}

/** Rules that could produce at least one occurrence inside [rangeStart, rangeEnd]. */
export async function fetchRulesInRange(
  db: SupabaseClient,
  userId: string,
  rangeStart: string,
  rangeEnd: string,
): Promise<StoredRecurrenceRule[]> {
  const { data, error } = await db
    .from("calendar_recurrence_rules")
    .select(RULE_SELECT)
    .eq("user_id", userId)
    .lte("dtstart_date", rangeEnd)
    .or(`until_date.is.null,until_date.gte.${rangeStart}`);
  if (error) throw error;
  return (data ?? []).map(ruleFromRow);
}

export async function fetchRuleById(
  db: SupabaseClient,
  userId: string,
  seriesId: string,
): Promise<StoredRecurrenceRule | null> {
  const { data, error } = await db
    .from("calendar_recurrence_rules")
    .select(RULE_SELECT)
    .eq("user_id", userId)
    .eq("series_id", seriesId)
    .maybeSingle();
  if (error) throw error;
  return data ? ruleFromRow(data) : null;
}

export async function fetchExceptionsForSeriesIds(
  db: SupabaseClient,
  userId: string,
  seriesIds: string[],
): Promise<StoredRecurrenceException[]> {
  if (seriesIds.length === 0) return [];
  const { data, error } = await db
    .from("calendar_recurrence_exceptions")
    .select(EXCEPTION_SELECT)
    .eq("user_id", userId)
    .in("series_id", seriesIds);
  if (error) throw error;
  return (data ?? []).map(exceptionFromRow);
}

export type NewRuleTemplate = {
  title: string;
  startTime?: string;
  endTime?: string;
  note?: string;
  color: string;
  durationDays: number;
  dtstart: string;
};

/** Create a brand-new series — exactly one row, regardless of how long (or
 *  "never ending") the recurrence is. */
export async function createRule(
  db: SupabaseClient,
  userId: string,
  template: NewRuleTemplate,
  rule: RecurrenceRule,
): Promise<StoredRecurrenceRule> {
  const seriesId = newRecurrenceGroupId();
  const row = {
    series_id: seriesId,
    user_id: userId,
    title: template.title,
    start_time: template.startTime ?? null,
    end_time: template.endTime ?? null,
    note: template.note ?? null,
    color: template.color,
    duration_days: template.durationDays,
    freq: rule.freq,
    interval_count: Math.max(1, Math.floor(rule.interval) || 1),
    byweekday: rule.byweekday && rule.byweekday.length ? rule.byweekday : null,
    dtstart_date: template.dtstart,
    until_date: rule.end.kind === "until" ? rule.end.date : null,
    occurrence_count: rule.end.kind === "count" ? rule.end.count : null,
  };
  const { data, error } = await db
    .from("calendar_recurrence_rules")
    .insert(row)
    .select(RULE_SELECT)
    .single();
  if (error) throw error;
  return ruleFromRow(data);
}

export type RuleTemplatePatch = Partial<{
  title: string;
  startTime: string | null;
  endTime: string | null;
  note: string | null;
  color: string;
  durationDays: number;
}>;

/** "Edit all events" — update the shared template fields, keep the pattern
 *  (freq/interval/byweekday/dtstart/until/count) untouched. */
export async function updateRuleTemplate(
  db: SupabaseClient,
  userId: string,
  seriesId: string,
  patch: RuleTemplatePatch,
): Promise<StoredRecurrenceRule> {
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.title !== undefined) updates.title = patch.title;
  if (patch.startTime !== undefined) updates.start_time = patch.startTime;
  if (patch.endTime !== undefined) updates.end_time = patch.endTime;
  if (patch.note !== undefined) updates.note = patch.note;
  if (patch.color !== undefined) updates.color = patch.color;
  if (patch.durationDays !== undefined) updates.duration_days = patch.durationDays;
  const { data, error } = await db
    .from("calendar_recurrence_rules")
    .update(updates)
    .eq("user_id", userId)
    .eq("series_id", seriesId)
    .select(RULE_SELECT)
    .single();
  if (error) throw error;
  return ruleFromRow(data);
}

/** Delete an entire series — cascades to its exceptions via FK. */
export async function deleteRule(
  db: SupabaseClient,
  userId: string,
  seriesId: string,
): Promise<void> {
  const { error } = await db
    .from("calendar_recurrence_rules")
    .delete()
    .eq("user_id", userId)
    .eq("series_id", seriesId);
  if (error) throw error;
}

/** "This and following" delete — shorten the rule so it ends the day before
 *  the split date, and drop any exceptions from that date onward (they no
 *  longer apply to anything). */
export async function truncateRuleBefore(
  db: SupabaseClient,
  userId: string,
  seriesId: string,
  splitDate: string,
): Promise<void> {
  const newUntil = addDaysYmd(splitDate, -1);
  const { error } = await db
    .from("calendar_recurrence_rules")
    .update({
      until_date: newUntil,
      occurrence_count: null,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId)
    .eq("series_id", seriesId);
  if (error) throw error;

  const { error: delErr } = await db
    .from("calendar_recurrence_exceptions")
    .delete()
    .eq("user_id", userId)
    .eq("series_id", seriesId)
    .gte("occurrence_date", splitDate);
  if (delErr) throw delErr;
}

/** "This and following" edit — shorten the old rule, create a new rule
 *  starting at the split date with the edited template (same pattern +
 *  original end condition carried forward), and migrate any exceptions
 *  from the split date onward onto the new series so previously-edited
 *  future occurrences keep their edits. */
export async function splitRuleAt(
  db: SupabaseClient,
  userId: string,
  oldRule: StoredRecurrenceRule,
  splitDate: string,
  newTemplate: RuleTemplatePatch,
): Promise<StoredRecurrenceRule> {
  await truncateRuleBeforeKeepingExceptions(db, userId, oldRule.seriesId, splitDate);

  const newSeriesId = newRecurrenceGroupId();
  const row = {
    series_id: newSeriesId,
    user_id: userId,
    title: newTemplate.title ?? oldRule.title,
    start_time: (newTemplate.startTime ?? oldRule.startTime) ?? null,
    end_time: (newTemplate.endTime ?? oldRule.endTime) ?? null,
    note: (newTemplate.note ?? oldRule.note) ?? null,
    color: newTemplate.color ?? oldRule.color,
    duration_days: newTemplate.durationDays ?? oldRule.durationDays,
    freq: oldRule.freq,
    interval_count: oldRule.interval,
    byweekday: oldRule.byweekday && oldRule.byweekday.length ? oldRule.byweekday : null,
    dtstart_date: splitDate,
    until_date: oldRule.until ?? null,
    occurrence_count: null, // count-based end became a date (see note below)
  };
  const { data, error } = await db
    .from("calendar_recurrence_rules")
    .insert(row)
    .select(RULE_SELECT)
    .single();
  if (error) throw error;

  await db
    .from("calendar_recurrence_exceptions")
    .update({ series_id: newSeriesId })
    .eq("user_id", userId)
    .eq("series_id", oldRule.seriesId)
    .gte("occurrence_date", splitDate);

  return ruleFromRow(data);
}

/** Like {@link truncateRuleBefore} but does NOT delete exceptions >= splitDate
 *  (used by split, which re-homes them onto the new series instead). */
async function truncateRuleBeforeKeepingExceptions(
  db: SupabaseClient,
  userId: string,
  seriesId: string,
  splitDate: string,
): Promise<void> {
  const newUntil = addDaysYmd(splitDate, -1);
  const { error } = await db
    .from("calendar_recurrence_rules")
    .update({
      until_date: newUntil,
      occurrence_count: null,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId)
    .eq("series_id", seriesId);
  if (error) throw error;
}

/** Edit "this event" — upsert a full-field override for one occurrence. */
export async function upsertModifiedException(
  db: SupabaseClient,
  userId: string,
  seriesId: string,
  occurrenceDate: string,
  fields: {
    title: string;
    date: string;
    endDate?: string;
    startTime?: string;
    endTime?: string;
    note?: string;
    color: string;
  },
): Promise<void> {
  const { error } = await db.from("calendar_recurrence_exceptions").upsert(
    {
      user_id: userId,
      series_id: seriesId,
      occurrence_date: occurrenceDate,
      kind: "modified",
      title: fields.title,
      date: fields.date,
      end_date: fields.endDate ?? null,
      start_time: fields.startTime ?? null,
      end_time: fields.endTime ?? null,
      note: fields.note ?? null,
      color: fields.color,
    },
    { onConflict: "series_id,occurrence_date" },
  );
  if (error) throw error;
}

/** Delete "this event" — tombstone one occurrence. */
export async function upsertCancelledException(
  db: SupabaseClient,
  userId: string,
  seriesId: string,
  occurrenceDate: string,
): Promise<void> {
  const { error } = await db.from("calendar_recurrence_exceptions").upsert(
    {
      user_id: userId,
      series_id: seriesId,
      occurrence_date: occurrenceDate,
      kind: "cancelled",
      title: null,
      date: null,
      end_date: null,
      start_time: null,
      end_time: null,
      note: null,
      color: null,
    },
    { onConflict: "series_id,occurrence_date" },
  );
  if (error) throw error;
}

/** Edit "all events" clears previously-modified occurrences (the user just
 *  redefined the series) but keeps cancelled ones — a deleted occurrence
 *  should stay deleted. */
export async function clearModifiedExceptions(
  db: SupabaseClient,
  userId: string,
  seriesId: string,
): Promise<void> {
  const { error } = await db
    .from("calendar_recurrence_exceptions")
    .delete()
    .eq("user_id", userId)
    .eq("series_id", seriesId)
    .eq("kind", "modified");
  if (error) throw error;
}

export function isBeforeOrEqual(a: string, b: string): boolean {
  return compareYmd(a, b) <= 0;
}
