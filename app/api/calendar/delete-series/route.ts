import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseForUserData } from "@/lib/supabase-server";

type Body = {
  eventId?: string;
  scope?: "one" | "all";
};

export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as Body;
    const eventId = body.eventId?.trim();
    const scope = body.scope === "all" ? "all" : "one";
    if (!eventId) {
      return NextResponse.json({ error: "eventId required" }, { status: 400 });
    }

    const db = supabaseForUserData();
    const { data: anchor, error: loadErr } = await db
      .from("calendar_events")
      .select(
        "id,title,start_time,end_time,color,recurrence_group_id",
      )
      .eq("id", eventId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (loadErr) throw loadErr;
    if (!anchor) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    let ids: string[] = [anchor.id];

    if (scope === "all") {
      if (anchor.recurrence_group_id) {
        const { data: rows, error } = await db
          .from("calendar_events")
          .select("id")
          .eq("user_id", user.id)
          .eq("recurrence_group_id", anchor.recurrence_group_id);
        if (error) throw error;
        ids = (rows ?? []).map((r) => r.id);
      } else {
        let q = db
          .from("calendar_events")
          .select("id")
          .eq("user_id", user.id)
          .eq("title", anchor.title)
          .eq("color", anchor.color);
        if (anchor.start_time) {
          q = q.eq("start_time", anchor.start_time);
        } else {
          q = q.is("start_time", null);
        }
        if (anchor.end_time) {
          q = q.eq("end_time", anchor.end_time);
        } else {
          q = q.is("end_time", null);
        }
        const { data: rows, error } = await q;
        if (error) throw error;
        ids = (rows ?? []).map((r) => r.id);
      }
    }

    ids = [...new Set(ids)];
    if (ids.length === 0) {
      return NextResponse.json({ deleted: 0, ids: [] });
    }

    const { error: delErr } = await db
      .from("calendar_events")
      .delete()
      .eq("user_id", user.id)
      .in("id", ids);
    if (delErr) throw delErr;

    await db.from("calendar_reminder_sent").delete().in("event_id", ids);

    return NextResponse.json({
      deleted: ids.length,
      ids,
      title: anchor.title,
    });
  } catch (e) {
    console.error("calendar delete-series", e);
    return NextResponse.json(
      { error: "Failed to delete series" },
      { status: 500 },
    );
  }
}
