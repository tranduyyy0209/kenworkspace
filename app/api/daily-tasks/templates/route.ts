import { NextResponse } from "next/server";
import { dailyTaskLocalDate } from "@/lib/daily-task-date";
import { getAuthUser } from "@/lib/get-auth-user";
import { resolveIeltsGuestOrAuthUser } from "@/lib/resolve-ielts-guest-user";
import { supabaseForUserData } from "@/lib/supabase-server";
import {
  GUARDIAN_HBR_DAILY_LABEL,
  GUARDIAN_HBR_DAILY_TARGET,
  GUARDIAN_HBR_READ_TASK_ID,
} from "@/lib/daily-guardian-hbr-read";
import { dailyNewsHubHref } from "@/lib/daily-news-hub-src";
import { normalizeDailyTaskHref } from "@/lib/daily-task-href";
import {
  CHESS_PUZZLES_DAILY_TARGET,
  DEFAULT_DAILY_TASK_TEMPLATES,
  DEFAULT_DAILY_TASK_TEMPLATE_IDS,
  CHESS_DAILY_TASK_TEMPLATES,
} from "@/lib/daily-task-defaults";
import { syncCounterTaskCompletion } from "@/lib/daily-task-counter-completion";
import { LEGACY_CHESS_TASK_IDS, RETIRED_DAILY_TASK_IDS } from "@/lib/daily-task-groups";
import { ensureIeltsSpeakingPracticeTemplate } from "@/lib/daily-task-ielts-migrations";
import {
  YOUTUBE_LEARN_TASK_ID,
  YOUTUBE_VOCAB_TARGET,
} from "@/lib/daily-youtube-learn";
import {
  VOCAB_AI_DAILY_HREF,
  VOCAB_AI_DAILY_LABEL,
  VOCAB_AI_DAILY_TARGET,
} from "@/lib/vocab-ai-daily";
import {
  VOCAB_PRACTICE_DAILY_LABEL,
  VOCAB_PRACTICE_DAILY_TARGET,
} from "@/lib/vocab-practice-daily";

type TemplateRow = {
  id: string;
  label: string;
  href: string;
  sort_order: number;
  target_count: number | null;
  is_default: boolean;
};

function toClient(row: TemplateRow) {
  return {
    id: row.id,
    label: row.label,
    href: normalizeDailyTaskHref(row.href),
    sortOrder: row.sort_order,
    targetCount: row.target_count,
    isDefault: row.is_default,
  };
}

async function respondWithTemplates(
  db: ReturnType<typeof supabaseForUserData>,
  userId: string,
  rows: TemplateRow[],
) {
  const withIelts = await ensureIeltsSpeakingPracticeTemplate(db, userId, rows);
  return NextResponse.json(withIelts.map((r) => toClient(r)));
}

async function fetchUserTemplates(db: ReturnType<typeof supabaseForUserData>, userId: string) {
  const { data } = await db
    .from("daily_task_templates")
    .select("id, label, href, sort_order, target_count, is_default")
    .eq("user_id", userId)
    .order("sort_order", { ascending: true });
  return (data ?? []) as TemplateRow[];
}

/** Replace legacy single chess row with the 4-task Chess group. */
async function migrateLegacyChessGroup(
  db: ReturnType<typeof supabaseForUserData>,
  userId: string,
  rows: TemplateRow[],
): Promise<TemplateRow[] | null> {
  const hasNewChess = rows.some((r) => r.id === "chess_game_15_10");
  const oldChess = rows.find((r) =>
    (LEGACY_CHESS_TASK_IDS as readonly string[]).includes(r.id),
  );
  if (hasNewChess || !oldChess) return null;

  const insertAt = oldChess.sort_order;
  const netAdd = CHESS_DAILY_TASK_TEMPLATES.length - 1;

  await db
    .from("daily_task_templates")
    .delete()
    .eq("user_id", userId)
    .in("id", [...LEGACY_CHESS_TASK_IDS]);

  const toBump = rows.filter(
    (r) => r.sort_order > insertAt && !(LEGACY_CHESS_TASK_IDS as readonly string[]).includes(r.id),
  );
  for (const r of toBump) {
    await db
      .from("daily_task_templates")
      .update({ sort_order: r.sort_order + netAdd })
      .eq("user_id", userId)
      .eq("id", r.id);
  }

  const seeds = CHESS_DAILY_TASK_TEMPLATES.map((t, i) => ({
    ...t,
    user_id: userId,
    sort_order: insertAt + i,
  }));
  await db.from("daily_task_templates").insert(seeds);

  return fetchUserTemplates(db, userId);
}

/** Merge split game-puzzle counter into unified `chess` before retiring Game puzzles task. */
async function mergeChessGamePuzzleCounterIntoUnified(
  db: ReturnType<typeof supabaseForUserData>,
  userId: string,
): Promise<void> {
  const today = dailyTaskLocalDate();
  const { data } = await db
    .from("daily_task_counters")
    .select("counter_key, value")
    .eq("user_id", userId)
    .eq("counter_date", today)
    .in("counter_key", ["chess", "chess_game"]);
  const chess = Number(
    data?.find((r) => r.counter_key === "chess")?.value ?? 0,
  );
  const game = Number(
    data?.find((r) => r.counter_key === "chess_game")?.value ?? 0,
  );
  if (game <= 0) return;
  const merged = chess + game;
  await db.from("daily_task_counters").upsert(
    {
      user_id: userId,
      counter_date: today,
      counter_key: "chess",
      value: merged,
    },
    { onConflict: "user_id,counter_date,counter_key" },
  );
  await syncCounterTaskCompletion(
    db,
    userId,
    today,
    "chess_puzzles_15",
    merged,
    CHESS_PUZZLES_DAILY_TARGET,
  );
}

/** Merge retired Word reminder counter into unified `vocab_practice`. */
async function mergeVocabReminderCounterIntoPractice(
  db: ReturnType<typeof supabaseForUserData>,
  userId: string,
): Promise<void> {
  const today = dailyTaskLocalDate();
  const { data } = await db
    .from("daily_task_counters")
    .select("counter_key, value")
    .eq("user_id", userId)
    .eq("counter_date", today)
    .in("counter_key", ["vocab_practice", "vocab_reminder"]);
  const practice = Number(
    data?.find((r) => r.counter_key === "vocab_practice")?.value ?? 0,
  );
  const reminder = Number(
    data?.find((r) => r.counter_key === "vocab_reminder")?.value ?? 0,
  );
  if (reminder <= 0) return;
  const merged = practice + reminder;
  await db.from("daily_task_counters").upsert(
    {
      user_id: userId,
      counter_date: today,
      counter_key: "vocab_practice",
      value: merged,
    },
    { onConflict: "user_id,counter_date,counter_key" },
  );
  await db
    .from("daily_task_counters")
    .delete()
    .eq("user_id", userId)
    .eq("counter_date", today)
    .eq("counter_key", "vocab_reminder");
  await syncCounterTaskCompletion(
    db,
    userId,
    today,
    "vocab_practice_daily",
    merged,
    VOCAB_PRACTICE_DAILY_TARGET,
  );
}

/** Merge retired Format vocabulary cards counter into unified `vocab_ai`. */
async function mergeVocabSaveCounterIntoCheckWords(
  db: ReturnType<typeof supabaseForUserData>,
  userId: string,
): Promise<void> {
  const today = dailyTaskLocalDate();
  const { data } = await db
    .from("daily_task_counters")
    .select("counter_key, value")
    .eq("user_id", userId)
    .eq("counter_date", today)
    .in("counter_key", ["vocab_ai", "vocab_save"]);
  const ai = Number(
    data?.find((r) => r.counter_key === "vocab_ai")?.value ?? 0,
  );
  const save = Number(
    data?.find((r) => r.counter_key === "vocab_save")?.value ?? 0,
  );
  if (save <= 0) return;
  const merged = ai + save;
  await db.from("daily_task_counters").upsert(
    {
      user_id: userId,
      counter_date: today,
      counter_key: "vocab_ai",
      value: merged,
    },
    { onConflict: "user_id,counter_date,counter_key" },
  );
  await db
    .from("daily_task_counters")
    .delete()
    .eq("user_id", userId)
    .eq("counter_date", today)
    .eq("counter_key", "vocab_save");
  await syncCounterTaskCompletion(
    db,
    userId,
    today,
    "vocab_10",
    merged,
    VOCAB_AI_DAILY_TARGET,
  );
}

/** Drop retired tasks (e.g. sentence check merged into vocab practice). */
async function purgeRetiredTemplates(
  db: ReturnType<typeof supabaseForUserData>,
  userId: string,
  rows: TemplateRow[],
): Promise<TemplateRow[]> {
  const retired = rows.filter((r) =>
    (RETIRED_DAILY_TASK_IDS as readonly string[]).includes(r.id),
  );
  if (retired.length === 0) return rows;
  if (retired.some((r) => r.id === "chess_game_puzzles_5")) {
    await mergeChessGamePuzzleCounterIntoUnified(db, userId);
  }
  if (retired.some((r) => r.id === "vocab_reminder_daily")) {
    await mergeVocabReminderCounterIntoPractice(db, userId);
  }
  if (retired.some((r) => r.id === "vocab_add_5")) {
    await mergeVocabSaveCounterIntoCheckWords(db, userId);
  }
  await db
    .from("daily_task_templates")
    .delete()
    .eq("user_id", userId)
    .in("id", [...RETIRED_DAILY_TASK_IDS]);
  return rows.filter(
    (r) => !(RETIRED_DAILY_TASK_IDS as readonly string[]).includes(r.id),
  );
}

/** GET — fast SELECT (pass ?migrate=1 for full migration path). */
export async function GET(req: Request) {
  const user = await resolveIeltsGuestOrAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = supabaseForUserData();
  const migrate = new URL(req.url).searchParams.get("migrate") === "1";

  if (!migrate) {
    const { listDailyTaskTemplatesFast } = await import(
      "@/lib/daily-task-templates-server"
    );
    const templates = await listDailyTaskTemplatesFast(db, user.id);
    return NextResponse.json(templates);
  }

  let rows = await fetchUserTemplates(db, user.id);

  const needsSeed = rows.length === 0;
  const LEGACY_IDS = new Set([
    "chess_puzzles_5", "chess", "flashcards_10", "flashcards",
    "ielts_listening", "listening", "ielts_speaking", "ielts-speaking",
    "news_category_sport",
  ]);
  const NEW_IDS = new Set(DEFAULT_DAILY_TASK_TEMPLATE_IDS);
  const hasLegacy = !needsSeed && rows.some((r) => LEGACY_IDS.has(r.id));
  const hasAnyNew = !needsSeed && rows.some((r) => NEW_IDS.has(r.id) && r.id !== "read_engoo");
  const needsMigration = hasLegacy && !hasAnyNew;

  if (needsSeed || needsMigration) {
    if (needsMigration) {
      await db.from("daily_task_templates").delete().eq("user_id", user.id);
    }
    const seeds = DEFAULT_DAILY_TASK_TEMPLATES.map((t) => ({ ...t, user_id: user.id }));
    await db.from("daily_task_templates").insert(seeds);
    return NextResponse.json(DEFAULT_DAILY_TASK_TEMPLATES.map((t) => toClient(t as TemplateRow)));
  }

  const migratedChess = await migrateLegacyChessGroup(db, user.id, rows);
  if (migratedChess) {
    return respondWithTemplates(db, user.id, migratedChess);
  }
  rows = await fetchUserTemplates(db, user.id);
  rows = await purgeRetiredTemplates(db, user.id, rows);

  const vocabAiTask = rows.find((r) => r.id === "vocab_10");
  if (
    vocabAiTask &&
    (vocabAiTask.target_count !== VOCAB_AI_DAILY_TARGET ||
      vocabAiTask.label !== VOCAB_AI_DAILY_LABEL ||
      vocabAiTask.href !== VOCAB_AI_DAILY_HREF)
  ) {
    await db
      .from("daily_task_templates")
      .update({
        label: VOCAB_AI_DAILY_LABEL,
        target_count: VOCAB_AI_DAILY_TARGET,
        href: VOCAB_AI_DAILY_HREF,
      })
      .eq("user_id", user.id)
      .eq("id", "vocab_10");
    vocabAiTask.label = VOCAB_AI_DAILY_LABEL;
    vocabAiTask.target_count = VOCAB_AI_DAILY_TARGET;
    vocabAiTask.href = VOCAB_AI_DAILY_HREF;
  }

  const hasPracticeTask = rows.some((r) => r.id === "vocab_practice_daily");
  if (!hasPracticeTask && rows.some((r) => r.id === "vocab_10")) {
    const vocabOrder = rows.find((r) => r.id === "vocab_10")?.sort_order ?? 3;
    const insertAt = vocabOrder + 1;
    const { data: bumpRows } = await db
      .from("daily_task_templates")
      .select("id, sort_order")
      .eq("user_id", user.id)
      .gte("sort_order", insertAt);
    for (const r of bumpRows ?? []) {
      await db
        .from("daily_task_templates")
        .update({ sort_order: r.sort_order + 1 })
        .eq("user_id", user.id)
        .eq("id", r.id);
    }
    await db.from("daily_task_templates").insert({
      user_id: user.id,
      id: "vocab_practice_daily",
      label: VOCAB_PRACTICE_DAILY_LABEL,
      href: "/flashcards/practice",
      sort_order: insertAt,
      target_count: VOCAB_PRACTICE_DAILY_TARGET,
      is_default: true,
    });
    rows = await fetchUserTemplates(db, user.id);
  }

  const practiceTask = rows.find((r) => r.id === "vocab_practice_daily");
  if (
    practiceTask &&
    (practiceTask.target_count !== VOCAB_PRACTICE_DAILY_TARGET ||
      practiceTask.label !== VOCAB_PRACTICE_DAILY_LABEL)
  ) {
    await db
      .from("daily_task_templates")
      .update({
        label: VOCAB_PRACTICE_DAILY_LABEL,
        target_count: VOCAB_PRACTICE_DAILY_TARGET,
      })
      .eq("user_id", user.id)
      .eq("id", "vocab_practice_daily");
    practiceTask.label = VOCAB_PRACTICE_DAILY_LABEL;
    practiceTask.target_count = VOCAB_PRACTICE_DAILY_TARGET;
  }

  const staleChessLabels: Record<string, string> = {
    chess_game_15_10: "Game 15|10",
    chess_analyze_wrong: "Solve missed puzzles",
    chess_learn_chapter: "Learn chess",
    chess_puzzles_15: "Solve puzzles",
  };
  const legacyChessLabels = new Set([
    "1 game 15|10",
    "1 ván 15|10",
    "Analyze game & solve missed puzzles",
    "Phân tích và giải puzzles ván sai",
    "Learn 1 new chapter",
    "Học 1 chapter mới",
    "Solve 15 puzzles",
    "Giải 15 puzzles",
    "Solve 10 puzzles",
    "Giải 10 puzzles",
  ]);
  for (const row of rows) {
    const en = staleChessLabels[row.id];
    if (!en) continue;
    const needsLabel =
      legacyChessLabels.has(row.label) || row.label !== en;
    if (needsLabel) {
      await db
        .from("daily_task_templates")
        .update({ label: en })
        .eq("user_id", user.id)
        .eq("id", row.id);
      row.label = en;
    }
  }
  const gameRow = rows.find((r) => r.id === "chess_game_15_10");
  if (gameRow && gameRow.target_count == null) {
    await db
      .from("daily_task_templates")
      .update({ target_count: 1 })
      .eq("user_id", user.id)
      .eq("id", "chess_game_15_10");
    gameRow.target_count = 1;
  }

  const lichessPuzzlesRow = rows.find((r) => r.id === "chess_puzzles_15");
  if (
    lichessPuzzlesRow &&
    (lichessPuzzlesRow.target_count == null ||
      lichessPuzzlesRow.target_count !== CHESS_PUZZLES_DAILY_TARGET)
  ) {
    await db
      .from("daily_task_templates")
      .update({
        target_count: CHESS_PUZZLES_DAILY_TARGET,
        label: "Solve puzzles",
      })
      .eq("user_id", user.id)
      .eq("id", "chess_puzzles_15");
    lichessPuzzlesRow.target_count = CHESS_PUZZLES_DAILY_TARGET;
    lichessPuzzlesRow.label = "Solve puzzles";
  }

  if (rows.some((r) => r.id === "read_hbr")) {
    await db
      .from("daily_task_templates")
      .delete()
      .eq("user_id", user.id)
      .eq("id", "read_hbr");
    rows = rows.filter((r) => r.id !== "read_hbr");
  }

  const hasGuardianRow = rows.some((r) => r.id === "read_guardian");
  const shouldInsertGuardian =
    rows.some((r) => r.id === "read_engoo") && !hasGuardianRow;

  if (shouldInsertGuardian) {
    const engooOrder =
      rows.find((r) => r.id === "read_engoo")?.sort_order ?? 0;
    const insertAt = engooOrder + 1;
    const { data: bumpRows } = await db
      .from("daily_task_templates")
      .select("id, sort_order")
      .eq("user_id", user.id)
      .gte("sort_order", insertAt);
    for (const r of bumpRows ?? []) {
      await db
        .from("daily_task_templates")
        .update({ sort_order: r.sort_order + 1 })
        .eq("user_id", user.id)
        .eq("id", r.id);
    }
    await db.from("daily_task_templates").insert({
      user_id: user.id,
      id: GUARDIAN_HBR_READ_TASK_ID,
      label: GUARDIAN_HBR_DAILY_LABEL,
      href: dailyNewsHubHref("guardian"),
      sort_order: insertAt,
      target_count: GUARDIAN_HBR_DAILY_TARGET,
      is_default: true,
    });
    rows = await purgeRetiredTemplates(
      db,
      user.id,
      await fetchUserTemplates(db, user.id),
    );
    return respondWithTemplates(db, user.id, rows);
  }

  const hasIeltsReading = rows.some((r) => r.id === "ielts_reading_passage");
  if (!hasIeltsReading) {
    const readingAnchor =
      rows.find((r) => r.id === "read_guardian") ??
      rows.find((r) => r.id === "read_engoo");
    const insertAt = (readingAnchor?.sort_order ?? -1) + 1;
    const { data: bumpRows } = await db
      .from("daily_task_templates")
      .select("id, sort_order")
      .eq("user_id", user.id)
      .gte("sort_order", insertAt);
    for (const r of bumpRows ?? []) {
      await db
        .from("daily_task_templates")
        .update({ sort_order: r.sort_order + 2 })
        .eq("user_id", user.id)
        .eq("id", r.id);
    }
    const ieltsTasks = DEFAULT_DAILY_TASK_TEMPLATES.filter(
      (t) => t.id === "ielts_reading_passage" || t.id === "ielts_listening_part",
    );
    for (const [i, t] of ieltsTasks.entries()) {
      await db.from("daily_task_templates").insert({
        user_id: user.id,
        id: t.id,
        label: t.label,
        href: t.href,
        sort_order: insertAt + i,
        target_count: t.target_count,
        is_default: true,
      });
    }
    rows = await purgeRetiredTemplates(
      db,
      user.id,
      await fetchUserTemplates(db, user.id),
    );
    return respondWithTemplates(db, user.id, rows);
  }

  const diaryRow = rows.find((r) => r.id === "diary_write");
  if (diaryRow && (diaryRow.target_count == null || diaryRow.target_count < 150)) {
    await db
      .from("daily_task_templates")
      .update({ target_count: 150, label: "Diary" })
      .eq("user_id", user.id)
      .eq("id", "diary_write");
    diaryRow.target_count = 150;
    diaryRow.label = "Diary";
  }

  const diaryLabelStale = rows.find(
    (r) => r.id === "diary_write" && r.label?.includes("word"),
  );
  if (diaryLabelStale) {
    await db
      .from("daily_task_templates")
      .update({ label: "Diary" })
      .eq("user_id", user.id)
      .eq("id", "diary_write");
    diaryLabelStale.label = "Diary";
  }

  const hasIeltsWatch = rows.some((r) => r.id === "ielts_watch");
  if (!hasIeltsWatch) {
    const meditation = rows.find((r) => r.id === "meditation_10min");
    const insertAt = meditation?.sort_order ?? 9;
    if (meditation && meditation.sort_order <= insertAt) {
      await db
        .from("daily_task_templates")
        .update({ sort_order: insertAt + 1 })
        .eq("user_id", user.id)
        .eq("id", "meditation_10min");
      meditation.sort_order = insertAt + 1;
    }
    await db.from("daily_task_templates").insert({
      user_id: user.id,
      id: "ielts_watch",
      label: "IELTS Writing",
      href: "/ielts-writing",
      sort_order: insertAt,
      target_count: 150,
      is_default: true,
    });
    rows = await purgeRetiredTemplates(
      db,
      user.id,
      await fetchUserTemplates(db, user.id),
    );
    return respondWithTemplates(db, user.id, rows);
  }

  const engooRow = rows.find((r) => r.id === "read_engoo");
  if (
    engooRow &&
    (engooRow.target_count == null ||
      engooRow.target_count > 10 ||
      engooRow.label?.includes("AI call") ||
      engooRow.label?.includes("phút"))
  ) {
    await db
      .from("daily_task_templates")
      .update({
        target_count: 1,
        label: "Daily News",
      })
      .eq("user_id", user.id)
      .eq("id", "read_engoo");
    engooRow.target_count = 1;
    engooRow.label = "Daily News";
  }

  const engooLabelStale = rows.find(
    (r) =>
      r.id === "read_engoo" &&
      r.label &&
      (r.label.includes("article") ||
        r.label.includes("AI call") ||
        r.label.includes("phút")),
  );
  if (engooLabelStale) {
    await db
      .from("daily_task_templates")
      .update({ label: "Daily News", target_count: 1 })
      .eq("user_id", user.id)
      .eq("id", "read_engoo");
    engooLabelStale.label = "Daily News";
    engooLabelStale.target_count = 1;
  }

  const vocabLabelStale = rows.find((r) => {
    if (r.id !== "vocab_10" || !r.label) return false;
    const label = r.label.trim();
    if (
      label === VOCAB_AI_DAILY_LABEL &&
      r.target_count === VOCAB_AI_DAILY_TARGET &&
      r.href === VOCAB_AI_DAILY_HREF
    ) {
      return false;
    }
    if (/^vocabulary$/i.test(label)) return true;
    if (/10 vocab/i.test(label)) return true;
    if (label.includes("Save 5")) return true;
    if (/words with ai/i.test(label)) return true;
    if (/discuss.*\d+.*word/i.test(label)) return true;
    if (/trao đổi.*\d+.*từ/i.test(label)) return true;
    if (/^call\s*ai$/i.test(label)) return true;
    if (/format vocab/i.test(label)) return true;
    if (r.target_count != null && r.target_count !== VOCAB_AI_DAILY_TARGET) return true;
    if (r.href !== VOCAB_AI_DAILY_HREF) return true;
    return false;
  });
  if (vocabLabelStale) {
    await db
      .from("daily_task_templates")
      .update({
        label: VOCAB_AI_DAILY_LABEL,
        target_count: VOCAB_AI_DAILY_TARGET,
        href: VOCAB_AI_DAILY_HREF,
      })
      .eq("user_id", user.id)
      .eq("id", "vocab_10");
    vocabLabelStale.label = VOCAB_AI_DAILY_LABEL;
    vocabLabelStale.target_count = VOCAB_AI_DAILY_TARGET;
    vocabLabelStale.href = VOCAB_AI_DAILY_HREF;
  }

  const guardianRow = rows.find((r) => r.id === GUARDIAN_HBR_READ_TASK_ID);
  const guardianLabelStale =
    guardianRow &&
    (guardianRow.label !== GUARDIAN_HBR_DAILY_LABEL ||
      guardianRow.target_count == null ||
      guardianRow.target_count < GUARDIAN_HBR_DAILY_TARGET);
  if (guardianLabelStale) {
    await db
      .from("daily_task_templates")
      .update({
        target_count: GUARDIAN_HBR_DAILY_TARGET,
        label: GUARDIAN_HBR_DAILY_LABEL,
      })
      .eq("user_id", user.id)
      .eq("id", GUARDIAN_HBR_READ_TASK_ID);
    guardianRow!.target_count = GUARDIAN_HBR_DAILY_TARGET;
    guardianRow!.label = GUARDIAN_HBR_DAILY_LABEL;
  }

  const ieltsWritingRow = rows.find((r) => r.id === "ielts_watch");
  if (
    ieltsWritingRow &&
    (ieltsWritingRow.target_count !== 150 ||
      ieltsWritingRow.href !== "/ielts-writing" ||
      ieltsWritingRow.label === "IELTS lesson (1h watch)")
  ) {
    await db
      .from("daily_task_templates")
      .update({
        label: "IELTS Writing",
        href: "/ielts-writing",
        target_count: 150,
      })
      .eq("user_id", user.id)
      .eq("id", "ielts_watch");
    ieltsWritingRow.label = "IELTS Writing";
    ieltsWritingRow.href = "/ielts-writing";
    ieltsWritingRow.target_count = 150;
  }

  const hasYoutubeLearn = rows.some((r) => r.id === YOUTUBE_LEARN_TASK_ID);
  if (!hasYoutubeLearn) {
    const ytSeed = DEFAULT_DAILY_TASK_TEMPLATES.find(
      (t) => t.id === YOUTUBE_LEARN_TASK_ID,
    );
    const anchor =
      rows.find((r) => r.id === "ielts_watch") ??
      rows.find((r) => r.id === "meditation_10min");
    const insertAt = ytSeed?.sort_order ?? (anchor?.sort_order ?? 13) + 1;
    const { data: bumpRows } = await db
      .from("daily_task_templates")
      .select("id, sort_order")
      .eq("user_id", user.id)
      .gte("sort_order", insertAt);
    for (const r of bumpRows ?? []) {
      await db
        .from("daily_task_templates")
        .update({ sort_order: r.sort_order + 1 })
        .eq("user_id", user.id)
        .eq("id", r.id);
    }
    await db.from("daily_task_templates").insert({
      user_id: user.id,
      id: YOUTUBE_LEARN_TASK_ID,
      label: ytSeed?.label ?? "YouTube learn",
      href: ytSeed?.href ?? "/videos",
      sort_order: insertAt,
      target_count: ytSeed?.target_count ?? YOUTUBE_VOCAB_TARGET,
      is_default: true,
    });
    rows = await fetchUserTemplates(db, user.id);
  }

  rows = await purgeRetiredTemplates(db, user.id, rows);
  return respondWithTemplates(db, user.id, rows);
}

/** POST — create a new manual task. Auto-track tasks must be hardcoded in
 *  feature code; this endpoint only creates manual rows. */
export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const label = typeof body?.label === "string" ? body.label.trim() : "";
  const href =
    typeof body?.href === "string" && body.href.trim()
      ? normalizeDailyTaskHref(body.href)
      : "/";
  const targetCountRaw = body?.targetCount;
  const targetCount =
    typeof targetCountRaw === "number" && Number.isFinite(targetCountRaw) && targetCountRaw > 0
      ? Math.floor(targetCountRaw)
      : null;

  if (!label || label.length > 100) {
    return NextResponse.json({ error: "Invalid label" }, { status: 400 });
  }

  const db = supabaseForUserData();

  // Find the next sort_order
  const { data: maxRow } = await db
    .from("daily_task_templates")
    .select("sort_order")
    .eq("user_id", user.id)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const sortOrder = (maxRow?.sort_order ?? -1) + 1;

  // Generate a unique id with a manual_ prefix so we can never collide with
  // an auto-track trigger id.
  const id = `manual_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const insert: TemplateRow & { user_id: string } = {
    id,
    user_id: user.id,
    label,
    href,
    sort_order: sortOrder,
    target_count: targetCount,
    is_default: false,
  };

  const { error } = await db.from("daily_task_templates").insert(insert);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json(toClient(insert));
}
