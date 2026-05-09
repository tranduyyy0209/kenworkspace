import { schedule } from "@netlify/functions";
import type { Handler } from "@netlify/functions";

/**
 * Netlify does not run Vercel Cron (`vercel.json`). This scheduled function
 * calls the same Next route as production would on Vercel: calendar + study grid + vocab push.
 *
 * Env (Netlify UI → Site configuration → Environment variables):
 * - CRON_SECRET — must match what GET /api/cron/calendar-reminders expects (Bearer).
 * - URL — set by Netlify on deploy (canonical site URL); fallback DEPLOY_PRIME_URL / NEXT_PUBLIC_SITE_URL.
 * - DISABLE_CALENDAR_REMINDERS_CRON=1 — skip fetch entirely (stops DB load; redeploy not required if env set).
 */
const inner: Handler = async () => {
  const disabled = /^(1|true|yes)$/i.test(
    process.env.DISABLE_CALENDAR_REMINDERS_CRON?.trim() ?? "",
  );
  if (disabled) {
    console.log("[calendar-reminders-cron] skipped (DISABLE_CALENDAR_REMINDERS_CRON)");
    return { statusCode: 200, body: "cron_disabled" };
  }

  // Prefer explicit site URL (custom domain); Netlify’s URL can be *.netlify.app on some contexts.
  const base =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.URL?.trim() ||
    process.env.DEPLOY_PRIME_URL?.trim();
  const secret = process.env.CRON_SECRET?.trim();
  if (!base || !secret) {
    console.error(
      "[calendar-reminders-cron] Missing URL or CRON_SECRET — set both in Netlify env",
    );
    return { statusCode: 500, body: "Misconfigured" };
  }
  const url = `${base.replace(/\/$/, "")}/api/cron/calendar-reminders`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${secret}` },
      // Stay under typical Netlify scheduled-invocation limits; fail fast vs hanging ~40s.
      signal: AbortSignal.timeout(35_000),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[calendar-reminders-cron] fetch failed", msg);
    return { statusCode: 504, body: `upstream_timeout_or_abort: ${msg}` };
  }
  const text = await res.text();
  console.log(
    "[calendar-reminders-cron]",
    res.status,
    text.length > 1200 ? `${text.slice(0, 1200)}…` : text,
  );
  return {
    statusCode: res.ok ? 200 : 502,
    body: text.slice(0, 30_000),
  };
};

/**
 * Every minute — matches `vercel.json` and `REMINDER_WINDOW_MS` (~5 min) for calendar/study pushes.
 * To stop all reminder traffic (e.g. Supabase overload): set DISABLE_CALENDAR_REMINDERS_CRON=1 in Netlify env.
 */
export const handler = schedule("* * * * *", inner);
