import { NextResponse } from "next/server";
import { runCalendarReminderSweep } from "@/lib/push/send-calendar-reminder";
import { runVocabGateReminderSweepForAllUsers } from "@/lib/push/send-vocab-gate-sweep";
import { runVocabReminderSweep } from "@/lib/push/send-vocab-reminder";
import { runDailyTasksReminderSweep } from "@/lib/push/send-daily-tasks-reminder";
import { runWeeklyReportSweep } from "@/lib/push/send-weekly-report";
import { isWebPushConfigured } from "@/lib/push/web-push-config";
import { getSiteUrl } from "@/lib/site-url";
import { getSupabaseServiceClient } from "@/lib/supabase-server";

/** Never cache cron responses at the edge. */
export const dynamic = "force-dynamic";

/**
 * Scheduled push sweep (calendar + shared study grid + IELTS vocab + daily tasks).
 *
 * Schedule: every fifteen minutes — see `vercel.json` `crons` and Netlify `calendar-reminders-cron.ts`.
 * Vocab: 2 words per user every 30 minutes (sequential queue). Vocab gate: sentence challenge every 15 minutes (push + in-app popup). Quiet hours 23:00–06:00 local calendar TZ. Daily tasks fire once per evening hour only.
 *
 * Auth: `Authorization: Bearer <CRON_SECRET>` (set `CRON_SECRET` on Vercel/Netlify; Vercel sends this header when using secure cron jobs).
 *
 * Requires `SUPABASE_SERVICE_ROLE_KEY`: `calendar_events` are per-user under RLS; without the service role
 * the sweep cannot read all users' rows.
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
    // How long each sweep took (ms), in the reply: to see what makes a run slow.
    const ms: Record<string, number> = {};
    const timed = <T,>(name: string, p: Promise<T>): Promise<T> => {
      const t0 = Date.now();
      return p.finally(() => {
        ms[name] = Date.now() - t0;
      });
    };
    const [calendar, vocab, vocabGate, dailyTasks, weeklyReport] = await Promise.all([
      timed("calendar", runCalendarReminderSweep(db, siteUrl)).catch((e) => {
        console.error("calendar-reminders: calendar sweep", e);
        return { checked: 0, sent: 0, errors: 0 };
      }),
      timed("vocab", runVocabReminderSweep(db, siteUrl)).catch((e) => {
        console.error("calendar-reminders: vocab sweep", e);
        return { sent: 0, errors: 0, skipped: `error: ${e instanceof Error ? e.message : String(e)}` };
      }),
      timed("vocabGate", runVocabGateReminderSweepForAllUsers(db, siteUrl)).catch((e) => {
        console.error("calendar-reminders: vocab-gate sweep", e);
        return { sent: 0, errors: 0, skipped: `error: ${e instanceof Error ? e.message : String(e)}` };
      }),
      timed("dailyTasks", runDailyTasksReminderSweep(db, siteUrl)).catch((e) => {
        console.error("calendar-reminders: daily-tasks sweep", e);
        return { sent: 0, errors: 0, skipped: `error: ${e instanceof Error ? e.message : String(e)}` };
      }),
      // Sunday 19:00 only (no-op the rest of the week).
      timed("weeklyReport", runWeeklyReportSweep(db, siteUrl)),
    ]);
    return NextResponse.json({
      ok: true,
      // If false on Netlify, sweeps no-op — still HTTP 200. Set NEXT_PUBLIC_VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY + VAPID_SUBJECT and redeploy.
      webPushConfigured: isWebPushConfigured(),
      checked: calendar.checked,
      sent: calendar.sent + vocab.sent + vocabGate.sent + dailyTasks.sent + weeklyReport.sent,
      errors: calendar.errors + vocab.errors + vocabGate.errors + dailyTasks.errors + weeklyReport.errors,
      calendar,
      vocab,
      vocabGate,
      dailyTasks,
      weeklyReport,
      ms,
    });
  } catch (e) {
    console.error("calendar-reminders cron", e);
    return NextResponse.json({ error: "Cron failed" }, { status: 500 });
  }
}
