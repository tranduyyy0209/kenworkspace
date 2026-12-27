/**
 * IELTS Writing feedback → sentences to fix again in the Mistake log. No AI call: the wrong and
 * right phrase are what differs between the learner's sentence and its correction.
 */
import { hintGivesAnswer, locatePhrase, normalizePhrase } from "@/lib/diary-mistakes/shared";
import type { WritingFix } from "@/lib/ielts-writing-feedback";
import { diffSentences, type DiffWord } from "@/lib/sentence-diff";

/** A longer change is a rewritten sentence, not one mistake to practise. */
const MAX_WORDS = 10;

export type WritingMistake = { wrote: string; correct: string; hint: string; tip: string };

const join = (words: DiffWord[]) => words.map((w) => w.text).join(" ");
/** The sentence goes on after the phrase: its commas and full stop are not part of the answer. */
const trimEdges = (s: string) => s.replace(/^[\s"'“”(\[]+|[\s"'“”.,;:!?)\]]+$/g, "");

/** Null when there is no phrase to practise: only data, capitals or punctuation, or all rewritten. */
export function writingMistakeFromFix(fix: WritingFix): WritingMistake | null {
  const { before, after } = diffSentences(fix.quote, fix.correct);
  let start = 0;
  while (start < before.length && start < after.length && !before[start].changed && !after[start].changed) start++;
  let endB = before.length;
  let endA = after.length;
  while (endB > start && endA > start && !before[endB - 1].changed && !after[endA - 1].changed) {
    endB--;
    endA--;
  }
  const changed = [...before, ...after].filter((w) => w.changed);
  // "26" → "25", "1970" → "1953": a fact of that chart, not English.
  if (!changed.length || changed.every((w) => /\d/.test(w.text))) return null;

  const phrase = () => ({
    wrote: trimEdges(join(before.slice(start, endB))),
    correct: trimEdges(join(after.slice(start, endA))),
  });
  /** Enough words to know what is asked, and the first place this phrase is found is the wrong one. */
  const clear = () => {
    const { wrote, correct } = phrase();
    if (!correct || wrote.split(/\s+/).filter(Boolean).length < 2) return false;
    const at = locatePhrase(join(before), wrote);
    return at != null && at.start >= join(before.slice(0, start)).length && at.start <= join(before.slice(0, start)).length + 3;
  };
  while (!clear() && (start > 0 || endB < before.length)) {
    if (start > 0) start--;
    if (!clear() && endB < before.length) {
      endB++;
      endA++;
    }
  }
  const { wrote, correct } = phrase();
  const key = normalizePhrase(wrote);
  if (!key || !correct || !clear() || key === normalizePhrase(correct)) return null;
  if (wrote.split(/\s+/).length > MAX_WORDS || correct.split(/\s+/).length > MAX_WORDS + 4) return null;
  const why = fix.why.trim().slice(0, 300);
  return { wrote, correct, tip: why, hint: hintGivesAnswer(why, wrote, correct) ? "" : why };
}
