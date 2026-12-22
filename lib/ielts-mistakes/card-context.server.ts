import "server-only";
import { db } from "@/lib/ielts-mistakes/db.server";
import { buildRedoQuestion } from "@/lib/ielts-mistakes/question-context.server";
import type { CardQuestionContext } from "@/lib/ielts-mistakes/question-types";

const MAX_TEXT = 400;

/**
 * Letter answers ("F", or "B / D") → the text of those options, so the card shows
 * "F. unpopular with spectators" instead of a bare letter.
 */
export function answerWithOptions(expected: string | string[], options: string): string {
  const answers = (Array.isArray(expected) ? expected : [expected]).map((a) => String(a).trim());
  if (!options.trim() || !answers.every((a) => /^[A-Z]$/i.test(a))) return answers.join(" / ");
  const lines = options.split(/\n+/).map((l) => l.trim());
  return answers
    .map((a) => {
      const line = lines.find((l) => new RegExp(`^${a}[.)\\s]`, "i").test(l));
      return line ? line.replace(/\s+/g, " ") : a;
    })
    .join(" / ");
}

function clip(s: string): string {
  // "Stonehenge: o builders used ____" → drop the stray list bullet after the heading.
  const t = s.replace(/\s+/g, " ").replace(/^([^:]{1,80}:) o /, "$1 ").trim();
  return t.length > MAX_TEXT ? `${t.slice(0, MAX_TEXT - 1)}…` : t;
}

/**
 * The test question behind each card: the question as written, the passage /
 * transcript sentence and the answer. Only for cards linked to a Reading or
 * Listening mistake with a known test and question; the rest are left out.
 */
export async function loadCardContexts(
  userId: string,
  cards: { id: string; mistake_id: string | null }[],
  opts: { audio?: boolean } = {},
): Promise<Record<string, CardQuestionContext>> {
  const mistakeIds = [...new Set(cards.map((c) => c.mistake_id).filter(Boolean))] as string[];
  if (mistakeIds.length === 0) return {};

  const { data: mistakes, error } = await db()
    .from("ielts_mistakes")
    .select("id,skill,set_id,test_id,question_numbers")
    .eq("user_id", userId)
    .in("id", mistakeIds);
  if (error) throw error;

  const byMistake = new Map<string, CardQuestionContext>();
  await Promise.all(
    (mistakes ?? []).map(async (m) => {
      const q = (m.question_numbers as number[] | null)?.[0];
      const skill = m.skill as string;
      if ((skill !== "reading" && skill !== "listening") || !m.set_id || !m.test_id || !q) return;
      try {
        const built = await buildRedoQuestion(skill, m.set_id, m.test_id, q, {
          light: true,
          tightClip: Boolean(opts.audio) && skill === "listening",
        });
        if (!built || (!built.questionText && !built.evidence)) return;
        byMistake.set(m.id as string, {
          skill,
          label: `Q${q}`,
          questionText: clip(built.questionText),
          evidence: clip(built.evidence),
          answer: clip(answerWithOptions(built.expected, built.options)),
          audio: opts.audio && built.audio && built.audio.endSec != null ? built.audio : null,
        });
      } catch {
        /* no context for this one */
      }
    }),
  );

  const out: Record<string, CardQuestionContext> = {};
  for (const c of cards) {
    const ctx = c.mistake_id ? byMistake.get(c.mistake_id) : undefined;
    if (ctx) out[c.id] = ctx;
  }
  return out;
}
