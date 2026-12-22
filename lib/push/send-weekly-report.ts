import type { SupabaseClient } from "@supabase/supabase-js";
import { formatInTimeZone } from "date-fns-tz";
import { ensureWebPushConfigured, isWebPushConfigured, webpush } from "@/lib/push/web-push-config";
import { shouldDropPushSubscription } from "@/lib/push/should-drop-push-subscription";
import { getDailyTaskTimeZone } from "@/lib/daily-task-date";
import { computeWeeklyReport, weeklyReportPushBody } from "@/lib/ielts-weekly-report.server";

/** Sunday, 19:00 Vietnam time. */
const REPORT_WEEKDAY = "7"; // ISO day of week: 7 = Sunday
const REPORT_HOUR = 19;

/** Sends each user with push turned on their IELTS week, once per Sunday evening. */
export async function runWeeklyReportSweep(
  db: SupabaseClient,
  siteUrl: string,
  opts: { force?: boolean } = {},
): Promise<{ sent: number; errors: number; skipped: string }> {
  try {
    if (!isWebPushConfigured()) return { sent: 0, errors: 0, skipped: "web-push not configured" };
    const tz = getDailyTaskTimeZone();
    const now = new Date();
    const weekday = formatInTimeZone(now, tz, "i");
    const hour = Number(formatInTimeZone(now, tz, "HH"));
    if (!opts.force && (weekday !== REPORT_WEEKDAY || hour !== REPORT_HOUR)) {
      return { sent: 0, errors: 0, skipped: "not Sunday 19:00" };
    }
    ensureWebPushConfigured();
    const dayKey = formatInTimeZone(now, tz, "yyyy-MM-dd");

    const { data: subs, error } = await db.from("push_subscriptions").select("user_id,endpoint,p256dh,auth");
    if (error) throw error;
    const byUser = new Map<string, { endpoint: string; p256dh: string; auth: string }[]>();
    for (const s of subs ?? []) {
      const list = byUser.get(s.user_id as string) ?? [];
      list.push({ endpoint: s.endpoint as string, p256dh: s.p256dh as string, auth: s.auth as string });
      byUser.set(s.user_id as string, list);
    }

    let sent = 0;
    let errors = 0;
    for (const [userId, userSubs] of byUser) {
      if (!opts.force) {
        const { error: logErr } = await db
          .from("calendar_reminder_sent")
          .insert({ user_id: userId, event_id: userId, kind: `weekly_report_${dayKey}` });
        if (logErr?.code === "23505") continue;
        if (logErr) throw logErr;
      }
      const report = await computeWeeklyReport(db, userId, now);
      const payload = JSON.stringify({
        title: "Tuần IELTS của bạn",
        body: weeklyReportPushBody(report),
        url: `${siteUrl.replace(/\/$/, "")}/ielts/weekly`,
        tag: `weekly-report-${dayKey}`,
      });
      for (const sub of userSubs) {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            payload,
            { TTL: 6 * 3600, urgency: "normal" },
          );
          sent += 1;
        } catch (e: unknown) {
          errors += 1;
          const wpe = e as { statusCode?: number; body?: string };
          if (shouldDropPushSubscription(wpe.statusCode, typeof wpe.body === "string" ? wpe.body : undefined)) {
            await db.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
          }
        }
      }
    }
    return { sent, errors, skipped: "" };
  } catch (e) {
    console.error("runWeeklyReportSweep", e);
    return { sent: 0, errors: 0, skipped: `error: ${e instanceof Error ? e.message : String(e)}` };
  }
}
