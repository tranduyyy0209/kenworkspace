import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseForUserData } from "@/lib/supabase-server";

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
};

const EVENT_SELECT =
  "id,title,date,end_date,start_time,end_time,note,color,recurrence_group_id";

function toEvent(r: Row) {
  return {
    id: r.id,
    title: r.title,
    date: r.date,
    endDate: r.end_date ?? undefined,
    startTime: r.start_time ?? undefined,
    endTime: r.end_time ?? undefined,
    note: r.note ?? undefined,
    color: r.color,
    recurrenceGroupId: r.recurrence_group_id ?? undefined,
  };
}

export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { data, error } = await supabaseForUserData()
      .from("calendar_events")
      .select(EVENT_SELECT)
      .eq("user_id", user.id)
      .order("date", { ascending: true })
      .order("start_time", { ascending: true });
    if (error) throw error;
    return NextResponse.json((data ?? []).map(toEvent));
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
