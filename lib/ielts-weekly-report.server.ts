import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { categoryLabel, isIeltsMistakeCategory } from "@/lib/ielts-mistakes/rules";
import { dailyTaskLocalDate } from "@/lib/daily-task-date";

const DAY_MS = 86_400_000;

export type SkillWeek = {
  /** Tests (Reading / Listening) or tasks (Writing) scored in the week. */
  count: number;
  /** Average band of those, null when none. */
  band: number | null;
  /** Same for the week before, to show the change. */
  prevBand: number | null;
};

export type WeeklyReport = {
  from: string;
  to: string;
  listening: SkillWeek;
  reading: SkillWeek;
  writing: SkillWeek;
  mistakes: { added: number; top: { label: string; count: number }[] };
  review: { redone: number; cards: number; spelling: number };
  dailyTasksDone: number;
  activeDays: number;
};

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 2) / 2 : null);

function inRange(iso: string | null | undefined, from: number, to: number): boolean {
  if (!iso) return false;
  const t = Date.parse(iso);
  return t >= from && t < to;
}

/** The last 7 days (to `now`) against the 7 before. */
export async function computeWeeklyReport(db: SupabaseClient, userId: string, now = new Date()): Promise<WeeklyReport> {
  const to = now.getTime();
  const from = to - 7 * DAY_MS;
  const prevFrom = from - 7 * DAY_MS;
  const sinceIso = new Date(prevFrom).toISOString();

  const [listening, reading, writing, mistakes, cards, spelling, tasks] = await Promise.all([
    db.from("listening_progress").select("band,submitted_at").eq("user_id", userId).gte("submitted_at", sinceIso),
    db.from("reading_progress").select("band,submitted_at").eq("user_id", userId).gte("submitted_at", sinceIso),
    db.from("writing_progress").select("feedback,updated_at").eq("user_id", userId).gte("updated_at", sinceIso),
    db.from("ielts_mistakes").select("category,created_at,redo_last_at").eq("user_id", userId),
    db.from("ielts_paraphrase_cards").select("last_reviewed_at").eq("user_id", userId).gte("last_reviewed_at", new Date(from).toISOString()),
    db.from("ielts_spelling_words").select("last_at").eq("user_id", userId).gte("last_at", new Date(from).toISOString()),
    db.from("daily_tasks").select("task_date").eq("user_id", userId).gte("task_date", new Date(from).toISOString().slice(0, 10)),
  ]);

  const examWeek = (rows: { band: number | null; submitted_at: string | null }[] | null): SkillWeek => {
    const list = rows ?? [];
    const cur = list.filter((r) => inRange(r.submitted_at, from, to) && typeof r.band === "number").map((r) => r.band!);
    const prev = list.filter((r) => inRange(r.submitted_at, prevFrom, from) && typeof r.band === "number").map((r) => r.band!);
    return { count: cur.length, band: avg(cur), prevBand: avg(prev) };
  };

  // Writing: the overall band of each task's latest feedback, by when the row changed.
  const writingBands = (start: number, end: number) => {
    const out: number[] = [];
    for (const r of (writing.data ?? []) as { feedback: Record<string, unknown> | null; updated_at: string }[]) {
      for (const key of ["task1History", "task2History"]) {
        const hist = r.feedback?.[key];
        if (Array.isArray(hist)) {
          for (const h of hist as { at?: string; overall?: number }[]) {
            if (typeof h?.overall === "number" && inRange(h.at, start, end)) out.push(h.overall);
          }
        }
      }
      if (!out.length && inRange(r.updated_at, start, end)) {
        for (const key of ["task1", "task2"]) {
          const fb = r.feedback?.[key] as { overall_band?: number } | undefined;
          if (typeof fb?.overall_band === "number") out.push(fb.overall_band);
        }
      }
    }
    return out;
  };
  const wCur = writingBands(from, to);
  const wPrev = writingBands(prevFrom, from);

  const mistakeRows = (mistakes.data ?? []) as { category: string | null; created_at: string; redo_last_at: string | null }[];
  const added = mistakeRows.filter((m) => inRange(m.created_at, from, to));
  const byCat = new Map<string, number>();
  for (const m of added) if (m.category) byCat.set(m.category, (byCat.get(m.category) ?? 0) + 1);
  const top = [...byCat.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([cat, count]) => ({ label: isIeltsMistakeCategory(cat) ? categoryLabel(cat, "vi") : cat, count }));

  // The last 7 Vietnam-time days, today included.
  const days = new Set(Array.from({ length: 7 }, (_, i) => dailyTaskLocalDate(new Date(to - i * DAY_MS))));
  const taskDates = ((tasks.data ?? []) as { task_date: string }[]).map((t) => t.task_date).filter((d) => days.has(d));

  return {
    from: new Date(from).toISOString(),
    to: new Date(to).toISOString(),
    listening: examWeek(listening.data as { band: number | null; submitted_at: string | null }[] | null),
    reading: examWeek(reading.data as { band: number | null; submitted_at: string | null }[] | null),
    writing: { count: wCur.length, band: avg(wCur), prevBand: avg(wPrev) },
    mistakes: { added: added.length, top },
    review: {
      redone: mistakeRows.filter((m) => inRange(m.redo_last_at, from, to)).length,
      cards: (cards.data ?? []).length,
      spelling: (spelling.data ?? []).length,
    },
    dailyTasksDone: taskDates.length,
    activeDays: new Set(taskDates).size,
  };
}

/** One line for the push notification. */
export function weeklyReportPushBody(r: WeeklyReport): string {
  const band = (label: string, s: SkillWeek) =>
    s.count ? `${label} ${s.band}${s.prevBand != null && s.band != null && s.band !== s.prevBand ? (s.band > s.prevBand ? "↑" : "↓") : ""}` : null;
  const parts = [band("L", r.listening), band("R", r.reading), band("W", r.writing)].filter(Boolean);
  const bits = [
    parts.length ? parts.join(" · ") : "Chưa làm đề nào",
    `${r.activeDays}/7 ngày học`,
    r.mistakes.top[0] ? `hay sai: ${r.mistakes.top[0].label}` : null,
  ].filter(Boolean);
  return bits.join(" — ");
}
