import type { SupabaseClient } from "@supabase/supabase-js";
import {
  dailyTaskLocalDate,
  getDailyTaskTimeZone,
} from "@/lib/daily-task-date";
import {
  CHESS_PUZZLES_DAILY_COUNTER_KEY,
  CHESS_PUZZLES_DAILY_TASK_KEY,
} from "@/lib/chess/chess-puzzle-daily-constants";
import { incrementDailyTaskCounterServer } from "@/lib/daily-task-counter-server";
import { syncCounterTaskCompletion } from "@/lib/daily-task-counter-completion";
import { resolveCounterTaskThreshold } from "@/lib/daily-task-counter-tasks";
import { pgOne } from "@/lib/chess/puzzles-api/db";
import { supabaseForUserData } from "@/lib/supabase-server";

export {
  CHESS_PUZZLES_DAILY_COUNTER_KEY,
  CHESS_PUZZLES_DAILY_TASK_KEY,
} from "@/lib/chess/chess-puzzle-daily-constants";

export type ChessDailyCounterSnapshot = {
  value: number;
  completed: boolean;
  threshold: number;
};

export async function chessDailyCounterDateForUser(
  _userId: string,
  _db: SupabaseClient = supabaseForUserData(),
): Promise<string> {
  return dailyTaskLocalDate();
}

export async function chessDailyCounterTimezoneForUser(
  _userId: string,
  _db: SupabaseClient = supabaseForUserData(),
): Promise<string> {
  return getDailyTaskTimeZone();
}

export async function readChessDailyCounterSnapshot(
  userId: string,
  date: string,
  db: SupabaseClient = supabaseForUserData(),
): Promise<ChessDailyCounterSnapshot | null> {
  const threshold = await resolveCounterTaskThreshold(
    db,
    userId,
    CHESS_PUZZLES_DAILY_TASK_KEY,
  );
  if (!threshold) return null;

  const { data: row } = await db
    .from("daily_task_counters")
    .select("value")
    .eq("user_id", userId)
    .eq("counter_date", date)
    .eq("counter_key", CHESS_PUZZLES_DAILY_COUNTER_KEY)
    .maybeSingle();

  const value =
    typeof row?.value === "number" && Number.isFinite(row.value) ? row.value : 0;
  return { value, completed: value >= threshold, threshold };
}

/** True when this solve should +1 the daily chess counter (once per puzzle per day). */
export async function shouldCountLibraryPuzzleSolveToday(
  userId: string,
  libPuzzleId: string,
  counterDate: string,
  timezone?: string,
): Promise<boolean> {
  const tz =
    timezone ?? (await chessDailyCounterTimezoneForUser(userId));
  const row = await pgOne<{ n: string | number }>(
    `SELECT COUNT(*) AS n
       FROM public.chess_attempts
      WHERE user_id = $1
        AND lib_puzzle_id = $2
        AND solved = TRUE
        AND (attempted_at AT TIME ZONE $4)::date = $3::date`,
    [userId, libPuzzleId, counterDate, tz],
  );
  return Number(row?.n ?? 0) === 0;
}

/** Distinct puzzles solved today (library + game) from attempt log. */
export async function countChessPuzzlesSolvedOnDate(
  userId: string,
  counterDate: string,
  timezone?: string,
): Promise<number> {
  const tz =
    timezone ?? (await chessDailyCounterTimezoneForUser(userId));
  const row = await pgOne<{ n: string | number }>(
    `SELECT COUNT(DISTINCT COALESCE(lib_puzzle_id, game_puzzle_id)) AS n
       FROM public.chess_attempts
      WHERE user_id = $1
        AND solved = TRUE
        AND (attempted_at AT TIME ZONE $3)::date = $2::date`,
    [userId, counterDate, tz],
  );
  return Number(row?.n ?? 0);
}

/**
 * Raise today's chess daily counter to match solved attempts (cross-device sync).
 */
export async function reconcileChessPuzzleDailyCounterFromAttempts(
  userId: string,
  counterDate: string,
  db: SupabaseClient = supabaseForUserData(),
): Promise<ChessDailyCounterSnapshot | null> {
  const solvedToday = await countChessPuzzlesSolvedOnDate(userId, counterDate);
  if (solvedToday <= 0) {
    return readChessDailyCounterSnapshot(userId, counterDate, db);
  }

  const threshold = await resolveCounterTaskThreshold(
    db,
    userId,
    CHESS_PUZZLES_DAILY_TASK_KEY,
  );
  if (!threshold) return null;

  const { data, error } = await db.rpc("set_daily_task_counter_max", {
    p_user_id: userId,
    p_date: counterDate,
    p_key: CHESS_PUZZLES_DAILY_COUNTER_KEY,
    p_value: solvedToday,
  });
  if (error) {
    console.error("reconcileChessPuzzleDailyCounterFromAttempts", error.message);
    return readChessDailyCounterSnapshot(userId, counterDate, db);
  }

  const value = typeof data === "number" ? data : solvedToday;
  const completed = await syncCounterTaskCompletion(
    db,
    userId,
    counterDate,
    CHESS_PUZZLES_DAILY_TASK_KEY,
    value,
    threshold,
  );
  return { value, completed, threshold };
}

/** Authoritative +1 when a library/game puzzle is newly solved today. */
export async function maybeIncrementChessPuzzleDailyCounter(
  userId: string,
  opts: {
    puzzleId: string;
    isGamePuzzle: boolean;
    solved: boolean;
    /** When false, skip increment (already solved this lib puzzle today). */
    countThisSolve: boolean;
    counterDate?: string;
  },
): Promise<ChessDailyCounterSnapshot | null> {
  if (!opts.solved || !opts.countThisSolve) {
    const date =
      opts.counterDate ?? (await chessDailyCounterDateForUser(userId));
    return readChessDailyCounterSnapshot(userId, date);
  }

  const date =
    opts.counterDate ?? (await chessDailyCounterDateForUser(userId));
  const db = supabaseForUserData();
  const result = await incrementDailyTaskCounterServer(
    db,
    userId,
    CHESS_PUZZLES_DAILY_COUNTER_KEY,
    CHESS_PUZZLES_DAILY_TASK_KEY,
    date,
  );
  if (!result) return readChessDailyCounterSnapshot(userId, date);
  return {
    value: result.value,
    completed: result.completed,
    threshold: result.threshold,
  };
}
