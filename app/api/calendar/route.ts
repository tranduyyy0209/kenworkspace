import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseForUserData } from "@/lib/supabase-server";
import { appLocalDateYmd } from "@/lib/app-timezone";
import {
  addDaysYmd,
  daysBetweenYmd,
  isValidYmd,
} from "@/lib/calendar/recurrence-dates";
import {
  expandRuleOccurrences,
} from "@/lib/calendar/recurrence-engine";
import {
  createRule,
  fetchExceptionsForSeriesIds,
  fetchRulesInRange,
} from "@/lib/calendar/recurrence-store";
import type { RecurrenceRule } from "@/lib/calendar/recurrence-types";
import type { CalendarEvent } from "@/app/calendar/calendar-shared";

type Row = {
  id: string;
  title: string;
  date: string;
  end_date: string | null;
  start_time: string | null;
  end_time: string | null;
  note: string | null;
  color: string;
  recurrence_group_id: string | null;
};

type EventInput = {
  title: string;
  date: string;
  endDate?: string;
  startTime?: string;
  endTime?: string;
  note?: string;
  color?: string;
  recurrenceGroupId?: string;
  /** Present only when creating a brand-new recurring series. */
  recurrence?: RecurrenceRule;
};

const EVENT_SELECT =
  "id,title,date,end_date,start_time,end_time,note,color,recurrence_group_id";

function toEvent(r: Row): CalendarEvent {
  return {
    id: r.id,
    title: r.title,
    date: r.date,
    endDate: r.end_date ?? undefined,
    startTime: r.start_time ?? undefined,
    endTime: r.end_time ?? undefined,
    note: r.note ?? undefined,
    color: r.color as CalendarEvent["color"],
    recurrenceGroupId: r.recurrence_group_id ?? undefined,
  };
}

/** Default window when the client doesn't specify one — generous enough to
 *  cover any reasonable calendar view without ever materializing rows for
 *  the (possibly unbounded) series itself. */
function defaultRange(): { from: string; to: string } {
  const today = appLocalDateYmd();
  return { from: addDaysYmd(today, -400), to: addDaysYmd(today, 800) };
}

export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const url = new URL(req.url);
    const fromParam = url.searchParams.get("from");
    const toParam = url.searchParams.get("to");
    const fallback = defaultRange();
    const rangeStart = isValidYmd(fromParam) ? fromParam : fallback.from;
    const rangeEnd = isValidYmd(toParam) ? toParam : fallback.to;

    const db = supabaseForUserData();
    const { data, error } = await db
      .from("calendar_events")
      .select(EVENT_SELECT)
      .eq("user_id", user.id)
      .order("date", { ascending: true })
      .order("start_time", { ascending: true });
    if (error) throw error;
    const plainEvents = (data ?? []).map(toEvent);

    // True recurrence: expand each rule's occurrences within the viewed
    // range on every request — nothing is ever materialized for this.
    const rules = await fetchRulesInRange(db, user.id, rangeStart, rangeEnd);
    const exceptions = await fetchExceptionsForSeriesIds(
      db,
      user.id,
      rules.map((r) => r.seriesId),
    );
    const virtualEvents = rules.flatMap((rule) =>
      expandRuleOccurrences(rule, exceptions, rangeStart, rangeEnd),
    );

    return NextResponse.json([...plainEvents, ...virtualEvents]);
  } catch (e) {
    console.error("calendar GET", e);
    return NextResponse.json({ error: "Failed to load events" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = await req.json().catch(() => ({}));

    // New true-recurrence creation path — one rule row, no occurrence rows.
    if (!Array.isArray(body?.events) && body?.recurrence) {
      const e = body as EventInput;
      if (!e?.title || !e?.date) {
        return NextResponse.json(
          { error: "title and date are required" },
          { status: 400 },
        );
      }
      const durationDays =
        e.endDate && e.endDate > e.date ? daysBetweenYmd(e.date, e.endDate) : 0;
      const db = supabaseForUserData();
      const rule = await createRule(
        db,
        user.id,
        {
          title: e.title,
          startTime: e.startTime,
          endTime: e.endTime,
          note: e.note,
          color: e.color ?? "blue",
          durationDays,
          dtstart: e.date,
        },
        e.recurrence!,
      );
      const [firstOccurrence] = expandRuleOccurrences(rule, [], e.date, e.date);
      return NextResponse.json(firstOccurrence ?? null);
    }

    const events: EventInput[] = Array.isArray(body?.events)
      ? body.events
      : body
        ? [body as EventInput]
        : [];
    if (events.length === 0) {
      return NextResponse.json({ error: "Missing payload" }, { status: 400 });
    }
    if (events.some((e) => !e?.title || !e?.date)) {
      return NextResponse.json(
        { error: "title and date are required" },
        { status: 400 },
      );
    }

    const insertRows = events.map((e) => ({
      user_id: user.id,
      title: e.title,
      date: e.date,
      end_date: e.endDate ?? null,
      start_time: e.startTime ?? null,
      end_time: e.endTime ?? null,
      note: e.note ?? null,
      color: e.color ?? "blue",
      recurrence_group_id: e.recurrenceGroupId ?? null,
    }));

    const { data, error } = await supabaseForUserData()
      .from("calendar_events")
      .insert(insertRows)
      .select(EVENT_SELECT);
    if (error) throw error;

    const out = (data ?? []).map(toEvent);
    return NextResponse.json(Array.isArray(body?.events) ? out : out[0]);
  } catch (e) {
    console.error("calendar POST", e);
    return NextResponse.json({ error: "Failed to create event" }, { status: 500 });
  }
}
