/**
 * Server-side glue between Supabase tables and the pure `computeStreak`
 * algorithm. Single entry point so both `/api/daily-tasks` and the new
 * `/api/streak/*` routes return the same shape.
 *
 * Freeze (sick day / travel) was removed — see streak_v3_remove_freezes.sql.
 * Forgiveness via 1-miss/7-day window is the only relaxation now.
 */

import { isVisibleDailyTaskTemplate } from "@/lib/daily-task-groups";
import { isDailyTaskScheduledOn } from "@/lib/daily-task-schedule";
import { computeStreak, type StreakOutput } from "@/lib/streak-compute";
import { dailyTaskLocalDate } from "@/lib/daily-task-date";
import { supabaseForUserData } from "@/lib/supabase-server";

const DEFAULT_LOOKBACK_DAYS = 90;

export type StreakStatusPayload = StreakOutput & {
    needsSkipRecoveryPrompt: boolean;
    yesterdayCompletion: {
        completedTasks: number;
        totalTasks: number;
        complete: boolean;
    };
    today: string;
};

function addDays(date: string, delta: number): string {
    const d = new Date(date + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + delta);
    return d.toISOString().slice(0, 10);
}

export async function getStreakStatus(
    userId: string,
    clientToday?: string,
): Promise<StreakStatusPayload> {
    const db = supabaseForUserData();

    const today = clientToday ?? dailyTaskLocalDate();
    const lookbackStart = addDays(today, -(DEFAULT_LOOKBACK_DAYS - 1));

    // All three reads are independent: one round trip instead of two.
    const [{ data: prefs }, { data: templates }, { data: completions }] = await Promise.all([
        db
            .from("user_streak_prefs")
            .select("timezone, threshold_pct, skip_recovery_enabled, streak_enabled")
            .eq("user_id", userId)
            .maybeSingle(),
        db
            .from("daily_task_templates")
            .select("id")
            .eq("user_id", userId),
        db
            .from("daily_tasks")
            .select("task_date, task_key")
            .eq("user_id", userId)
            .gte("task_date", lookbackStart)
            .lte("task_date", today)
            .not("completed_at", "is", null),
    ]);

    const thresholdPct = prefs?.threshold_pct ?? 100;
    const skipRecoveryEnabled = prefs?.skip_recovery_enabled ?? true;
    const visibleTemplateIds = (templates ?? [])
        .map((t) => t.id)
        .filter((id) => isVisibleDailyTaskTemplate(id));
    const templateCount = visibleTemplateIds.length || 5;
    const visibleTemplateIdSet = new Set(visibleTemplateIds);

    const scheduledCountForDate = (date: string) =>
        visibleTemplateIds.filter((id) => isDailyTaskScheduledOn(id, date)).length || templateCount;

    const completionsByDate = new Map<string, number>();
    const perDateKeys = new Map<string, Set<string>>();
    for (const row of completions ?? []) {
        if (!visibleTemplateIdSet.has(row.task_key)) continue;
        // A weekday-only task done on another day is a bonus, not a substitute.
        if (!isDailyTaskScheduledOn(row.task_key, row.task_date)) continue;
        const set = perDateKeys.get(row.task_date) ?? new Set<string>();
        set.add(row.task_key);
        perDateKeys.set(row.task_date, set);
    }
    for (const [date, keys] of perDateKeys) {
        completionsByDate.set(date, keys.size);
    }

    const streak = computeStreak({
        today,
        completionsByDate,
        templateCount,
        thresholdPct,
        lookbackDays: DEFAULT_LOOKBACK_DAYS,
        scheduledCountForDate,
    });

    const yesterday = addDays(today, -1);
    const yesterdayKeys = perDateKeys.get(yesterday)?.size ?? 0;
    const yesterdayRequired = Math.max(
        1,
        Math.ceil(scheduledCountForDate(yesterday) * (thresholdPct / 100)),
    );
    const yesterdayComplete = yesterdayKeys >= yesterdayRequired;
    // If today is already complete, the recovery prompt is moot — user is
    // back on track, no need to remind them about yesterday's miss.
    const todayKeys = perDateKeys.get(today)?.size ?? 0;
    const todayComplete = todayKeys >= streak.minRequiredTasks;

    let needsSkipRecoveryPrompt = false;
    if (
        skipRecoveryEnabled &&
        streak.yesterdayMissed &&
        !yesterdayComplete &&
        !todayComplete
    ) {
        const { data: dismissed } = await db
            .from("streak_recovery_dismissals")
            .select("action")
            .eq("user_id", userId)
            .eq("dismiss_date", today)
            .maybeSingle();
        if (!dismissed) needsSkipRecoveryPrompt = true;
    }

    return {
        ...streak,
        needsSkipRecoveryPrompt,
        yesterdayCompletion: {
            completedTasks: yesterdayKeys,
            totalTasks: scheduledCountForDate(yesterday),
            complete: yesterdayComplete,
        },
        today,
    };
}
