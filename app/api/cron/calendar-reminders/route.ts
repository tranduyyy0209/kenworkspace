import { NextResponse } from "next/server";
import { runCalendarReminderSweep } from "@/lib/push/send-calendar-reminder";
import { runStudyScheduleReminderSweep } from "@/lib/push/send-study-schedule-reminder";
import { runVocabReminderSweep } from "@/lib/push/send-vocab-reminder";
import { runDailyTasksReminderSweep } from "@/lib/push/send-daily-tasks-reminder";
import { getSiteUrl } from "@/lib/site-url";
import { getSupabaseServiceClient } from "@/lib/supabase-server";

/**
 * Call every minute (e.g. Vercel Cron or external cron with CRON_SECRET).
 * Calendar + shared study grid + vocab reminder (same push subscriptions; vocab deduped per 15 min).
 * Authorization: Bearer <CRON_SECRET>
 *
 * Requires SUPABASE_SERVICE_ROLE_KEY: calendar_events are per-user under RLS; anon sees no rows,
 * so calendar reminders would never fire while study grid (shared table) could still work.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return NextResponse.json(
      { error: "CRON_SECRET is not set" },
      { status: 503 },
    );
  }
  const auth = req.headers.get("authorization");
  const bearer = auth?.startsWith("Bearer ") ? auth.slice(7).trim() : null;
  if (bearer !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const db = getSupabaseServiceClient();
    if (!db) {
      return NextResponse.json(
        {
          error:
            "SUPABASE_SERVICE_ROLE_KEY is not set; calendar reminders need service role to read all users’ events",
        },
        { status: 503 },
      );
    }
    const siteUrl = getSiteUrl();
    // Isolated sweeps: one throwing (DB blip, bad row) must not take down the others.
    const [calendar, studySchedule, vocab, dailyTasks] = await Promise.all([
      runCalendarReminderSweep(db, siteUrl).catch((e) => {
        console.error("calendar-reminders: calendar sweep", e);
        return { checked: 0, sent: 0, errors: 0 };
      }),
      runStudyScheduleReminderSweep(db, siteUrl).catch((e) => {
        console.error("calendar-reminders: study schedule sweep", e);
        return { checked: 0, sent: 0, errors: 0 };
      }),
      runVocabReminderSweep(db, siteUrl).catch((e) => {
        console.error("calendar-reminders: vocab sweep", e);
        return { sent: 0, errors: 0, skipped: `error: ${e instanceof Error ? e.message : String(e)}` };
      }),
      runDailyTasksReminderSweep(db, siteUrl).catch((e) => {
        console.error("calendar-reminders: daily-tasks sweep", e);
        return { sent: 0, errors: 0, skipped: `error: ${e instanceof Error ? e.message : String(e)}` };
      }),
    ]);
    return NextResponse.json({
      ok: true,
      checked: calendar.checked + studySchedule.checked,
      sent: calendar.sent + studySchedule.sent + vocab.sent + dailyTasks.sent,
      errors: calendar.errors + studySchedule.errors + vocab.errors + dailyTasks.errors,
      calendar,
      studySchedule,
      vocab,
      dailyTasks,
    });
  } catch (e) {
    console.error("calendar-reminders cron", e);
    return NextResponse.json({ error: "Cron failed" }, { status: 500 });
  }
}
