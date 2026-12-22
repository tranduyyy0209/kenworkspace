import "server-only";

import { db } from "@/lib/ielts-mistakes/db.server";
import { answerKeyFor } from "@/lib/ielts-mistakes/answer-key.server";
import { buildRedoQuestion } from "@/lib/ielts-mistakes/question-context.server";
import {
  SPELLING_COMMON_WORDS,
  SPELLING_NEW_COMMON_PER_DAY,
  type SpellingItem,
  type SpellingSource,
} from "@/lib/ielts-mistakes/spelling";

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
 * Listening words from the Mistake log, near-misses in submitted Listening
 * tests, and the common list, a few new ones a day. Spelling practice is
 * dictation, so Reading mistakes never enter it (old ones are taken out).
 */
export async function seedSpellingWords(userId: string): Promise<void> {
  const now = Date.now();
  const seeds: Seed[] = [];

  const { data: mistakes } = await db()
    .from("ielts_mistakes")
    .select("skill,set_id,test_id,question_numbers,target_word,user_answer")
    .eq("user_id", userId)
    .not("target_word", "is", null)
    .neq("target_word", "");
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

  const { data: tests } = await db()
    .from("listening_progress")
    .select("set_id,test_id,answers")
    .eq("user_id", userId)
    .not("submitted_at", "is", null)
    .not("answers", "is", null);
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

  // Common words: a few new ones a day, so they do not all land at once.
  const { count } = await db()
    .from("ielts_spelling_words")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("source", "common");
  if ((count ?? 0) < SPELLING_COMMON_WORDS.length) {
    SPELLING_COMMON_WORDS.forEach((word, i) => {
      seeds.push({
        word,
        source: "common",
        set_id: null,
        test_id: null,
        question_number: null,
        wrote: null,
        due_at: new Date(now + Math.floor(i / SPELLING_NEW_COMMON_PER_DAY) * DAY_MS).toISOString(),
      });
    });
  }

  await removeNonListeningMistakeWords(
    userId,
    new Set(seeds.filter((x) => x.source === "mistake").map((x) => x.word.toLowerCase())),
  );

  // One row per word (the first source wins: mistake, then listening, then common).
  const byWord = new Map<string, Seed>();
  for (const s of seeds) {
    const k = s.word.toLowerCase();
    if (!byWord.has(k)) byWord.set(k, s);
  }
  if (byWord.size === 0) return;
  const { error } = await db()
    .from("ielts_spelling_words")
    .upsert(
      [...byWord.values()].map((s) => ({ ...s, user_id: userId })),
      { onConflict: "user_id,word", ignoreDuplicates: true },
    );
  if (error) throw error;
}

/** Takes out Mistake log words that no Listening mistake gives (Reading ones). */
async function removeNonListeningMistakeWords(userId: string, listeningWords: Set<string>): Promise<void> {
  const { data, error } = await db()
    .from("ielts_spelling_words")
    .select("id,word")
    .eq("user_id", userId)
    .eq("source", "mistake");
  if (error) throw error;
  const ids = (data ?? []).filter((r) => !listeningWords.has(String(r.word).toLowerCase())).map((r) => r.id as string);
  if (!ids.length) return;
  const { error: delErr } = await db().from("ielts_spelling_words").delete().eq("user_id", userId).in("id", ids);
  if (delErr) throw delErr;
}

/** Words answered since `sinceIso` (the start of the user's day): today's progress. */
export async function countSpellingDoneSince(userId: string, sinceIso: string): Promise<number> {
  const { count, error } = await db()
    .from("ielts_spelling_words")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("last_at", sinceIso);
  if (error) throw error;
  return count ?? 0;
}

export async function countDueSpelling(userId: string): Promise<number> {
  const { count, error } = await db()
    .from("ielts_spelling_words")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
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
};

/** Up to `limit` words due now, each with the sentence (and its audio) it came from when known. */
export async function dueSpellingItems(userId: string, limit: number): Promise<{ items: SpellingItem[]; due: number }> {
  const nowIso = new Date().toISOString();
  const { data, error, count } = await db()
    .from("ielts_spelling_words")
    .select("id,word,source,set_id,test_id,question_number,wrote,box,streak", { count: "exact" })
    .eq("user_id", userId)
    .is("mastered_at", null)
    .lte("due_at", nowIso)
    .order("due_at", { ascending: true })
    .limit(200);
  if (error) throw error;
  // Words from your own tests first, then the common list.
  const rank = (s: string) => (s === "listening" ? 0 : s === "mistake" ? 1 : 2);
  const rows = ((data ?? []) as Row[]).sort((a, b) => rank(a.source) - rank(b.source)).slice(0, limit);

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
        const withQuestion = {
          ...base,
          question: built.questionText.replace(/_{2,}/g, " ____ ").replace(/\s+/g, " ").trim(),
          label: `${built.testLabel} · Q${r.question_number}`,
        };
        // Only a sentence that has the word in it.
        const escaped = r.word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const hasWord = new RegExp(`\\b${escaped}\\b`, "i").test(built.evidence);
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

/** Spaced review: right → later (3 in a row = learnt); wrong → back tomorrow. */
export const SPELLING_INTERVAL_DAYS = [1, 3, 7, 14] as const;
export const SPELLING_MASTER_STREAK = 3;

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
  const days = correct ? SPELLING_INTERVAL_DAYS[box]! : 1;
  const { error: upErr } = await db()
    .from("ielts_spelling_words")
    .update({
      box,
      streak,
      attempts: (row.attempts ?? 0) + 1,
      lapses: (row.lapses ?? 0) + (correct ? 0 : 1),
      last_at: new Date(now).toISOString(),
      due_at: new Date(now + days * DAY_MS).toISOString(),
      mastered_at: streak >= SPELLING_MASTER_STREAK ? new Date(now).toISOString() : null,
    })
    .eq("user_id", userId)
    .eq("id", id);
  if (upErr) throw upErr;
}
