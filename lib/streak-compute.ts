

type StreakInput = {
    today: string; // YYYY-MM-DD
    completionsByDate: Map<string, number>; // date -> distinctCompletedTaskCount
    templateCount: number; // current number of tasks in the user's template
    thresholdPct?: number; // default 100
    /** How many calendar days back to scan. 90 covers ~3 months which is plenty
     *  for both current-streak and longest-streak in this dataset. */
    lookbackDays?: number;
    /** Tasks scheduled on a date (weekday-only tasks); default templateCount every day. */
    scheduledCountForDate?: (date: string) => number;
};

export type StreakStatus =
    | "active"
    | "at_risk"
    | "broken"
    | "never_started";

export type StreakOutput = {
    currentStreak: number;
    longestStreak: number;
    lastActiveDate: string | null;
    /** Misses within the last 7 calendar days (today inclusive). */
    missCountThisWeek: number;
    minRequiredTasks: number;
    status: StreakStatus;
    /** True when yesterday was a miss + today not yet complete + within recovery window. */
    yesterdayMissed: boolean;
};

function addDays(date: string, delta: number): string {
    const d = new Date(date + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + delta);
    return d.toISOString().slice(0, 10);
}

function isComplete(
    completionsByDate: Map<string, number>,
    date: string,
    minRequired: number,
): boolean {
    return (completionsByDate.get(date) ?? 0) >= minRequired;
}

export function computeStreak(input: StreakInput): StreakOutput {
    const {
        today,
        completionsByDate,
        templateCount,
        thresholdPct = 100,
        lookbackDays = 90,
        scheduledCountForDate,
    } = input;

    const requiredFor = (date: string) =>
        Math.max(
            1,
            Math.ceil(
                ((scheduledCountForDate ? scheduledCountForDate(date) : templateCount) || 5) *
                    (thresholdPct / 100),
            ),
        );
    const minRequired = requiredFor(today);

    // Earliest date the user has any activity. Days older than this are
    // "before the user signed up" — they're not misses, just pre-history.
    // Without this anchor, a brand-new "5 in a row" user looks `at_risk`
    // because day-6 and day-7 (pre-existence) get counted as missed days.
    let oldestActivity: string | null = null;
    for (const date of completionsByDate.keys()) {
        if (oldestActivity === null || date < oldestActivity) {
            oldestActivity = date;
        }
    }

    // --- Walk back from today, build current run ---
    let cursor = today;
    let currentRun = 0;
    let lastActive: string | null = null;
    let consecutiveMisses = 0;
    // Misses spent inside the current run (forgivable, within 7-day window).
    const currentRunMisses: string[] = [];

    const cursorAtToday = today;

    for (let i = 0; i < lookbackDays; i += 1) {
        const day = cursor;
        // Walked past the user's first-ever activity → stop, the user wasn't
        // around earlier so don't count those days as misses.
        if (oldestActivity !== null && day < oldestActivity) break;
        const complete = isComplete(completionsByDate, day, requiredFor(day));

        if (complete) {
            currentRun += 1;
            consecutiveMisses = 0;
            if (lastActive === null) lastActive = day;
        } else {
            // Miss.
            // Special case: today's miss is OK because the day is still in
            // progress — anchor the streak at yesterday instead of breaking.
            if (day === cursorAtToday && i === 0) {
                cursor = addDays(cursor, -1);
                continue;
            }
            consecutiveMisses += 1;
            if (consecutiveMisses >= 2) break;
            // Track miss date and check 7-day rolling window.
            currentRunMisses.push(day);
            const windowStart = addDays(day, -6);
            const inWindow = currentRunMisses.filter((d) => d >= windowStart).length;
            if (inWindow >= 2) break;
            // 1 miss within the 7-day window is forgiven — keep the run going.
        }
        cursor = addDays(cursor, -1);
    }

    // --- Longest streak: scan once more, tracking every run length ---
    let longestRun = 0;
    let runHere = 0;
    let consecMissHere = 0;
    let missDatesHere: string[] = [];
    cursor = today;
    for (let i = 0; i < lookbackDays; i += 1) {
        const day = cursor;
        const complete = isComplete(completionsByDate, day, requiredFor(day));

        if (complete) {
            runHere += 1;
            if (runHere > longestRun) longestRun = runHere;
            consecMissHere = 0;
        } else {
            consecMissHere += 1;
            if (consecMissHere >= 2) {
                runHere = 0;
                missDatesHere = [];
            } else {
                missDatesHere.push(day);
                const windowStart = addDays(day, -6);
                const inWindow = missDatesHere.filter((d) => d >= windowStart).length;
                if (inWindow >= 2) {
                    runHere = 0;
                    missDatesHere = [];
                }
            }
        }
        cursor = addDays(cursor, -1);
    }
    if (currentRun > longestRun) longestRun = currentRun;

    // --- Misses in last 7 days (today inclusive) ---
    // Only count *forgiven* misses inside the active run window — not "pre-
    // streak" days where the user simply hadn't started using the app yet.
    // (Otherwise a brand-new "5 in a row" user would show as `at_risk`
    // because days before they signed up look like misses.)
    const windowStart = addDays(today, -6);
    const missCountThisWeek = currentRunMisses.filter(
        (d) => d >= windowStart,
    ).length;

    const yesterdayMissed = !isComplete(
        completionsByDate,
        addDays(today, -1),
        requiredFor(addDays(today, -1)),
    );
    const todayComplete = isComplete(completionsByDate, today, minRequired);

    let status: StreakStatus;
    if (currentRun === 0) {
        const recentActivity = (() => {
            for (let i = 0; i < 14; i += 1) {
                if ((completionsByDate.get(addDays(today, -i)) ?? 0) > 0) return true;
            }
            return false;
        })();
        status = recentActivity ? "broken" : "never_started";
    } else if (!todayComplete && missCountThisWeek >= 1) {
        // Only flag at_risk when today is still incomplete AND the 7-day
        // miss budget has been used. Once today is done, the user is back
        // on track regardless of past misses inside the forgiveness window.
        status = "at_risk";
    } else status = "active";

    return {
        currentStreak: currentRun,
        longestStreak: longestRun,
        lastActiveDate: lastActive,
        missCountThisWeek,
        minRequiredTasks: minRequired,
        status,
        yesterdayMissed,
    };
}
