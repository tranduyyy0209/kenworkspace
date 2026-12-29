import "server-only";

import { db } from "@/lib/ielts-mistakes/db.server";
import { answerKeyFor } from "@/lib/ielts-mistakes/answer-key.server";
import { buildRedoQuestion } from "@/lib/ielts-mistakes/question-context.server";
import type { SpellingItem, SpellingSource } from "@/lib/ielts-mistakes/spelling";

const DAY_MS = 86_400_000;

function clean(s: string): string {
  return s.toLowerCase().replace(/[^a-z' -]/g, "").replace(/\s+/g, " ").trim();
}

function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0]!;
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j]!;
      dp[j] = Math.min(dp[j]! + 1, dp[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length]!;
}

/** "boots / boot" or ["a (wooden) box"] → the plain word answers worth spelling. */
function wordAnswers(v: string | string[] | undefined): string[] {
  if (v == null) return [];
  return (Array.isArray(v) ? v : [v])
    .flatMap((x) => String(x).split("/"))
    .map((x) => x.replace(/\([^)]*\)/g, " ").trim())
    .filter((x) => /^[a-z][a-z' -]{2,40}$/i.test(x) && x.split(/\s+/).length <= 3);
}

/**
 * A Listening answer that was nearly right: one or two letters off (or a
 * missing / extra -s), i.e. a spelling slip rather than a wrong idea.
 */
function nearMiss(wrote: string, expected: string[]): string | null {
  const u = clean(wrote);
  if (u.length < 3) return null;
  let best: { word: string; d: number } | null = null;
  for (const e of expected) {
    const c = clean(e);
    if (!c || c === u) return null; // right (a variant matches)
    const d = levenshtein(u, c);
    const limit = c.length >= 9 ? 3 : c.length >= 5 ? 2 : 1;
    if (d >= 1 && d <= limit && (!best || d < best.d)) best = { word: e.trim(), d };
  }
  return best?.word ?? null;
}

type Seed = {
  word: string;
  source: SpellingSource;
  set_id: string | null;
  test_id: string | null;
  question_number: number | null;
  wrote: string | null;
  due_at: string;
};

/**
 * Adds any new words to the user's list (existing words are left alone):
 * Listening words from the Mistake log and near-misses in submitted Listening
 * tests. Spelling practice is dictation, so Reading mistakes never enter it (old ones are taken out).
 */
/** When each user's words were last seeded (per server instance): seeding is skipped for a while after. */
const seededAt = new Map<string, number>();
const SEED_EVERY_MS = 10 * 60 * 1000;

/** Seed again on the next request (a mistake was logged or a test submitted). */
export function forgetSpellingSeed(userId: string): void {
  seededAt.delete(userId);
}

export async function seedSpellingWords(userId: string): Promise<void> {
  const last = seededAt.get(userId);
  if (last && Date.now() - last < SEED_EVERY_MS) return;
  await seedSpellingWordsNow(userId);
  seededAt.set(userId, Date.now());
}

async function seedSpellingWordsNow(userId: string): Promise<void> {
  const now = Date.now();
  const seeds: Seed[] = [];

  // The four reads at once: one round trip instead of four.
  const [{ data: mistakes }, { data: tests }, commonWords, existingMistakeWords] = await Promise.all([
    db()
      .from("ielts_mistakes")
      .select("skill,set_id,test_id,question_numbers,target_word,user_answer")
      .eq("user_id", userId)
      .not("target_word", "is", null)
      .neq("target_word", ""),
    db()
      .from("listening_progress")
      .select("set_id,test_id,answers")
      .eq("user_id", userId)
      .not("submitted_at", "is", null)
      .not("answers", "is", null),
    db()
      .from("ielts_spelling_words")
      .select("id,word")
      .eq("user_id", userId)
      .eq("source", "common"),
    db().from("ielts_spelling_words").select("id,word").eq("user_id", userId).eq("source", "mistake"),
  ]);
  for (const m of mistakes ?? []) {
    const word = String(m.target_word ?? "").trim();
    if (!word || m.skill !== "listening") continue;
    seeds.push({
      word,
      source: "mistake",
      set_id: m.set_id ?? null,
      test_id: m.test_id ?? null,
      question_number: (m.question_numbers as number[] | null)?.[0] ?? null,
      wrote: (m.user_answer as string | null) || null,
      due_at: new Date(now).toISOString(),
    });
  }

  for (const row of tests ?? []) {
    const key = answerKeyFor("listening", row.set_id, row.test_id);
    if (!key) continue;
    const answers = (row.answers ?? {}) as Record<string, unknown>;
    for (const [qText, raw] of Object.entries(answers)) {
      const q = Number(qText);
      if (!Number.isFinite(q) || typeof raw !== "string" || !raw.trim()) continue;
      const word = nearMiss(raw, wordAnswers(key[q] as string | string[] | undefined));
      if (!word) continue;
      seeds.push({
        word,
        source: "listening",
        set_id: row.set_id,
        test_id: row.test_id,
        question_number: q,
        wrote: raw.trim(),
        due_at: new Date(now).toISOString(),
      });
    }
  }

  if (existingMistakeWords.error) throw existingMistakeWords.error;
  if (commonWords.error) throw commonWords.error;
  const listeningWords = new Set(seeds.filter((x) => x.source === "mistake").map((x) => x.word.toLowerCase()));
  const staleIds = (existingMistakeWords.data ?? [])
    .filter((r) => !listeningWords.has(String(r.word).toLowerCase()))
    .map((r) => r.id as string);

  // One row per word (the first source wins: mistake, then listening).
  const byWord = new Map<string, Seed>();
  for (const s of seeds) {
    const k = s.word.toLowerCase();
    if (!byWord.has(k)) byWord.set(k, s);
  }
  // A word of the old general list that the user now got wrong in a test: it becomes their own word.
  const nowOwn = (commonWords.data ?? []).flatMap((r) => {
    const seed = byWord.get(String(r.word).toLowerCase());
    return seed ? [{ id: r.id as string, seed }] : [];
  });
  for (const { id, seed } of nowOwn) {
    const { error } = await db()
      .from("ielts_spelling_words")
      .update({ ...seed, box: 0, streak: 0, mastered_at: null })
      .eq("user_id", userId)
      .eq("id", id);
    if (error) throw error;
    byWord.delete(seed.word.toLowerCase());
  }
  // Takes out Mistake log words no Listening mistake gives (Reading ones), and adds new words: at once.
  const [del, up] = await Promise.all([
    staleIds.length
      ? db().from("ielts_spelling_words").delete().eq("user_id", userId).in("id", staleIds)
      : Promise.resolve({ error: null }),
    byWord.size
      ? db()
          .from("ielts_spelling_words")
          .upsert(
            [...byWord.values()].map((s) => ({ ...s, user_id: userId })),
            { onConflict: "user_id,word", ignoreDuplicates: true },
          )
      : Promise.resolve({ error: null }),
  ]);
  if (del.error) throw del.error;
  if (up.error) throw up.error;
}

/** Words answered since `sinceIso` (the start of the user's day): today's progress. */
export async function countSpellingDoneSince(userId: string, sinceIso: string): Promise<number> {
  const { count, error } = await db()
    .from("ielts_spelling_words")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .neq("source", "common")
    .gte("last_at", sinceIso);
  if (error) throw error;
  return count ?? 0;
}

/** The words answered since `sinceIso`: how many right, and the ones spelt wrong. */
export async function spellingResultsSince(
  userId: string,
  sinceIso: string,
): Promise<{ right: number; missed: string[] }> {
  const { data, error } = await db()
    .from("ielts_spelling_words")
    .select("word,streak")
    .eq("user_id", userId)
    .neq("source", "common")
    .gte("last_at", sinceIso)
    .order("last_at", { ascending: true });
  if (error) throw error;
  const rows = (data ?? []) as { word: string; streak: number }[];
  const missed = rows.filter((r) => r.streak === 0).map((r) => r.word);
  return { right: rows.length - missed.length, missed };
}

/** The day's progress is kept with the daily-task counters, so every device shows the same. */
const SPELLING_COUNTER_KEY = "ielts_spelling";
/** How many of the round questions answered were right. */
const SPELLING_RIGHT_KEY = "ielts_spelling_right";

/** Round questions answered on `date` (SPELLING_DAY_DONE = the day is finished), and how many were right. */
export async function readSpellingProgress(userId: string, date: string): Promise<{ progress: number; right: number }> {
  const { data, error } = await db()
    .from("daily_task_counters")
    .select("counter_key,value")
    .eq("user_id", userId)
    .eq("counter_date", date)
    .in("counter_key", [SPELLING_COUNTER_KEY, SPELLING_RIGHT_KEY]);
  if (error) throw error;
  const rows = (data ?? []) as { counter_key: string; value: number }[];
  const read = (key: string) => rows.find((r) => r.counter_key === key)?.value ?? 0;
  return { progress: read(SPELLING_COUNTER_KEY), right: read(SPELLING_RIGHT_KEY) };
}

/** Both only ever go up. */
export async function saveSpellingProgress(
  userId: string,
  date: string,
  progress: number,
  right: number,
): Promise<void> {
  const raise = (key: string, value: number) =>
    db().rpc("set_daily_task_counter_max", { p_user_id: userId, p_date: date, p_key: key, p_value: value });
  const saved = await Promise.all([
    raise(SPELLING_COUNTER_KEY, progress),
    ...(right > 0 ? [raise(SPELLING_RIGHT_KEY, right)] : []),
  ]);
  for (const { error } of saved) if (error) throw error;
}

export async function countDueSpelling(userId: string): Promise<number> {
  const { count, error } = await db()
    .from("ielts_spelling_words")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .neq("source", "common")
    .is("mastered_at", null)
    .lte("due_at", new Date().toISOString());
  if (error) throw error;
  return count ?? 0;
}

type Row = {
  id: string;
  word: string;
  source: string;
  set_id: string | null;
  test_id: string | null;
  question_number: number | null;
  wrote: string | null;
  box: number;
  streak: number;
  last_at: string | null;
};

/** Up to `limit` words due now, each with the sentence (and its audio) it came from when known. */
export async function dueSpellingItems(userId: string, limit: number): Promise<{ items: SpellingItem[]; due: number }> {
  const nowIso = new Date().toISOString();
  const { data, error, count } = await db()
    .from("ielts_spelling_words")
    .select("id,word,source,set_id,test_id,question_number,wrote,box,streak,last_at", { count: "exact" })
    .eq("user_id", userId)
    .neq("source", "common")
    .is("mastered_at", null)
    .lte("due_at", nowIso)
    .order("due_at", { ascending: true })
    .limit(200);
  if (error) throw error;
  // Never practised first, so old words cannot fill the day;
  // then reviews, the longest waiting first.
  const rank = (r: Row) => (r.last_at ? 2 : r.source === "listening" ? 0 : 1);
  const rows = ((data ?? []) as Row[]).sort((a, b) => rank(a) - rank(b)).slice(0, limit);

  const items = await Promise.all(
    rows.map(async (r): Promise<SpellingItem> => {
      const base: SpellingItem = {
        id: r.id,
        word: r.word,
        source: r.source as SpellingSource,
        wrote: r.wrote ?? "",
        streak: r.streak,
        sentence: "",
        question: "",
        audio: null,
        label: "",
      };
      if (!r.set_id || !r.test_id || !r.question_number) return base;
      try {
        const built = await buildRedoQuestion("listening", r.set_id, r.test_id, r.question_number, {
          light: true,
          tightClip: true,
        });
        if (!built) return base;
        const escaped = r.word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        // Only a sentence that has the word in it.
        const hasWord = new RegExp(`\\b${escaped}\\b`, "i").test(built.evidence);
        // Right before: only the word is read out. The same question and clip would be
        // answered from memory, not by spelling.
        if (r.streak > 0) return hasWord ? { ...base, sentence: built.evidence.slice(0, 400) } : base;
        const withQuestion = {
          ...base,
          question: built.questionText.replace(/_{2,}/g, " ____ ").replace(/\s+/g, " ").trim(),
          label: `${built.testLabel} · Q${r.question_number}`,
        };
        if (!hasWord) return withQuestion;
        return {
          ...withQuestion,
          sentence: built.evidence.slice(0, 400),
          audio: built.audio?.endSec != null ? built.audio : null,
        };
      } catch {
        return base;
      }
    }),
  );
  return { items, due: count ?? rows.length };
}

/** Spaced review: right → later; wrong → again in two days, never the very next day. */
const SPELLING_INTERVAL_DAYS = [1, 5, 14] as const;
const SPELLING_WRONG_DAYS = 2;
/** Right this many times in a row = learnt; a word never spelt wrong needs one less. */
const SPELLING_MASTER_STREAK = 3;

export async function recordSpelling(userId: string, id: string, correct: boolean): Promise<void> {
  const { data: row, error } = await db()
    .from("ielts_spelling_words")
    .select("box,streak,attempts,lapses")
    .eq("user_id", userId)
    .eq("id", id)
    .single();
  if (error) throw error;
  const now = Date.now();
  const box = correct ? Math.min((row.box ?? 0) + 1, SPELLING_INTERVAL_DAYS.length - 1) : 0;
  const streak = correct ? (row.streak ?? 0) + 1 : 0;
  const days = correct ? SPELLING_INTERVAL_DAYS[box]! : SPELLING_WRONG_DAYS;
  const lapses = (row.lapses ?? 0) + (correct ? 0 : 1);
  const learnt = streak >= (lapses === 0 ? SPELLING_MASTER_STREAK - 1 : SPELLING_MASTER_STREAK);
  const { error: upErr } = await db()
    .from("ielts_spelling_words")
    .update({
      box,
      streak,
      attempts: (row.attempts ?? 0) + 1,
      lapses,
      last_at: new Date(now).toISOString(),
      due_at: new Date(now + days * DAY_MS).toISOString(),
      mastered_at: learnt ? new Date(now).toISOString() : null,
    })
    .eq("user_id", userId)
    .eq("id", id);
  if (upErr) throw upErr;
}
