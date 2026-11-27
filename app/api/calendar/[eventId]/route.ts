import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseForUserData } from "@/lib/supabase-server";
import { addDaysYmd, daysBetweenYmd } from "@/lib/calendar/recurrence-dates";
import {
  buildOccurrenceId,
  parseOccurrenceId,
  type RecurrenceEditScope,
} from "@/lib/calendar/recurrence-types";
import {
  clearModifiedExceptions,
  deleteRule,
  fetchRuleById,
  splitRuleAt,
  truncateRuleBefore,
  updateRuleTemplate,
  upsertCancelledException,
  upsertModifiedException,
  type RuleTemplatePatch,
} from "@/lib/calendar/recurrence-store";
import type { CalendarEvent } from "@/app/calendar/calendar-shared";

type Params = {
    params: Promise<{
        eventId: string;
    }>;
};

type OccurrenceBody = {
  scope?: RecurrenceEditScope;
  title?: string;
  date?: string;
  endDate?: string;
  startTime?: string;
  endTime?: string;
  note?: string;
  color?: string;
};

function readScope(body: OccurrenceBody): RecurrenceEditScope {
  return body.scope === "all" || body.scope === "following" ? body.scope : "this";
}

function templatePatchFromBody(body: OccurrenceBody): RuleTemplatePatch {
  return {
    title: body.title,
    startTime: body.startTime ?? null,
    endTime: body.endTime ?? null,
    note: body.note ?? null,
    color: body.color,
    durationDays:
      body.date && body.endDate && body.endDate > body.date
        ? daysBetweenYmd(body.date, body.endDate)
        : 0,
  };
}

function ruleToOccurrenceEvent(
  id: string,
  seriesId: string,
  occurrenceDate: string,
  rule: { title: string; startTime?: string; endTime?: string; note?: string; color: string; durationDays: number },
): CalendarEvent {
  return {
    id,
    date: occurrenceDate,
    endDate: rule.durationDays > 0 ? addDaysYmd(occurrenceDate, rule.durationDays) : undefined,
    title: rule.title,
    startTime: rule.startTime,
    endTime: rule.endTime,
    note: rule.note,
    color: rule.color as CalendarEvent["color"],
    recurrenceGroupId: seriesId,
    isRecurring: true,
  };
}

/** Occurrence-aware edit for a rule-generated event. Plain real-row events
 *  never reach this function — see the `parseOccurrenceId` guard below. */
async function patchOccurrence(
  userId: string,
  seriesId: string,
  occurrenceDate: string,
  body: OccurrenceBody,
): Promise<NextResponse> {
  const db = supabaseForUserData();
  const rule = await fetchRuleById(db, userId, seriesId);
  if (!rule) {
    return NextResponse.json({ error: "Series not found" }, { status: 404 });
  }
  const scope = readScope(body);
  const patch = templatePatchFromBody(body);
  const id = buildOccurrenceId(seriesId, occurrenceDate);

  if (scope === "this") {
    await upsertModifiedException(db, userId, seriesId, occurrenceDate, {
      title: body.title ?? rule.title,
      date: body.date ?? occurrenceDate,
      endDate: body.endDate,
      startTime: body.startTime ?? rule.startTime,
      endTime: body.endTime ?? rule.endTime,
      note: body.note ?? rule.note,
      color: body.color ?? rule.color,
    });
    return NextResponse.json({
      id,
      date: body.date ?? occurrenceDate,
      endDate: body.endDate,
      title: body.title ?? rule.title,
      startTime: body.startTime ?? rule.startTime,
      endTime: body.endTime ?? rule.endTime,
      note: body.note ?? rule.note,
      color: (body.color ?? rule.color) as CalendarEvent["color"],
      recurrenceGroupId: seriesId,
      isRecurring: true,
    } satisfies CalendarEvent);
  }

  // "following" starting at the series' own first occurrence has nothing
  // before it to preserve — behaves exactly like "all".
  if (scope === "all" || occurrenceDate === rule.dtstart) {
    const updated = await updateRuleTemplate(db, userId, seriesId, patch);
    await clearModifiedExceptions(db, userId, seriesId);
    return NextResponse.json(ruleToOccurrenceEvent(id, seriesId, occurrenceDate, updated));
  }

  const newRule = await splitRuleAt(db, userId, rule, occurrenceDate, patch);
  return NextResponse.json(
    ruleToOccurrenceEvent(
      buildOccurrenceId(newRule.seriesId, occurrenceDate),
      newRule.seriesId,
      occurrenceDate,
      newRule,
    ),
  );
}

async function deleteOccurrence(
  userId: string,
  seriesId: string,
  occurrenceDate: string,
  scope: RecurrenceEditScope,
): Promise<NextResponse> {
  const db = supabaseForUserData();
  const rule = await fetchRuleById(db, userId, seriesId);
  if (!rule) {
    return NextResponse.json({ error: "Series not found" }, { status: 404 });
  }

  if (scope === "this") {
    await upsertCancelledException(db, userId, seriesId, occurrenceDate);
    return NextResponse.json({ ok: true });
  }
  if (scope === "all" || occurrenceDate === rule.dtstart) {
    await deleteRule(db, userId, seriesId);
    return NextResponse.json({ ok: true });
  }
  await truncateRuleBefore(db, userId, seriesId, occurrenceDate);
  return NextResponse.json({ ok: true });
}

export async function PATCH(req: Request, { params }: Params) {
    const user = await getAuthUser(req);
    if (!user)
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { eventId } = await params;
    try {
        const body = await req.json().catch(() => ({}));

        const occ = parseOccurrenceId(eventId);
        if (occ) {
          return await patchOccurrence(user.id, occ.seriesId, occ.date, body as OccurrenceBody);
        }

        const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (body.title !== undefined)
            updates.title = body.title;
        if (body.date !== undefined)
            updates.date = body.date;
        if (body.endDate !== undefined)
            updates.end_date = body.endDate ?? null;
        if (body.startTime !== undefined)
            updates.start_time = body.startTime ?? null;
        if (body.endTime !== undefined)
            updates.end_time = body.endTime ?? null;
        if (body.note !== undefined)
            updates.note = body.note ?? null;
        if (body.color !== undefined)
            updates.color = body.color;
        const { data, error } = await supabaseForUserData()
            .from("calendar_events")
            .update(updates)
            .eq("id", eventId)
            .eq("user_id", user.id)
            .select("id,title,date,end_date,start_time,end_time,note,color")
            .single();
        if (error)
            throw error;
        await supabaseForUserData()
            .from("calendar_reminder_sent")
            .delete()
            .eq("event_id", eventId);
        return NextResponse.json({
            id: data.id,
            title: data.title,
            date: data.date,
            endDate: data.end_date ?? undefined,
            startTime: data.start_time ?? undefined,
            endTime: data.end_time ?? undefined,
            note: data.note ?? undefined,
            color: data.color,
        });
    }
    catch (e) {
        console.error("calendar PATCH", e);
        return NextResponse.json({ error: "Failed to update event" }, { status: 500 });
    }
}
export async function DELETE(req: Request, { params }: Params) {
    const user = await getAuthUser(req);
    if (!user)
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { eventId } = await params;
    try {
        const occ = parseOccurrenceId(eventId);
        if (occ) {
          const body = await req.json().catch(() => ({}));
          const scope = readScope(body as OccurrenceBody);
          return await deleteOccurrence(user.id, occ.seriesId, occ.date, scope);
        }

        const { error } = await supabaseForUserData()
            .from("calendar_events")
            .delete()
            .eq("id", eventId)
            .eq("user_id", user.id);
        if (error)
            throw error;
        await supabaseForUserData()
            .from("calendar_reminder_sent")
            .delete()
            .eq("event_id", eventId);
        return NextResponse.json({ ok: true });
    }
    catch (e) {
        console.error("calendar DELETE", e);
        return NextResponse.json({ error: "Failed to delete event" }, { status: 500 });
    }
}
