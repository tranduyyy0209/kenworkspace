import { redoAnswerKind } from "@/lib/ielts-mistakes/grade";

/** The part of a passage to show for one question: [start, end) in its text. */
export type PassageFocus = { start: number; end: number };

/**
 * Tasks where a shorter passage gives the answer away: matching headings,
 * "which paragraph contains…", and matching statements to people / dates.
 */
const NEEDS_WHOLE_PASSAGE =
  /\bheadings?\b|\bwhich (?:paragraph|section)|\b(?:paragraph|section)s? contains?\b|\bmatch each\b|\blook at the following\b/i;

/** Gap filling: notes, summary, table, sentences, diagram labels, short answers. */
const GAP_FILL = /\b(?:complete|label) the\b|\bfrom the passage for each answer\b/i;

type Word = { text: string; at: number };

function wordsOf(s: string): Word[] {
  return Array.from(s.matchAll(/[\p{L}\p{M}\p{N}]+/gu), (m) => ({
    // "kākāpō" in the passage is "kakapo" in some quotes.
    text: m[0].normalize("NFD").replace(/\p{M}/gu, "").toLowerCase(),
    at: m.index,
  }));
}

function findRun(words: Word[], needle: Word[], from = 0): number {
  if (needle.length === 0) return -1;
  for (let i = from; i + needle.length <= words.length; i++) {
    if (needle.every((w, k) => words[i + k].text === w.text)) return i;
  }
  return -1;
}

/** Paragraphs as ranges; a lone label or heading ("A", "Early years") joins the one below it. */
function paragraphsOf(passage: string): PassageFocus[] {
  const out: PassageFocus[] = [];
  let pendingStart: number | null = null;
  for (const m of passage.matchAll(/\S[\s\S]*?(?=\n\s*\n|\s*$(?![\s\S]))/g)) {
    const start: number = pendingStart ?? m.index;
    const body = m[0].trim();
    if (body.length < 80 && !/[.!?]["'”’)]*$/.test(body)) {
      pendingStart = start;
      continue;
    }
    pendingStart = null;
    out.push({ start, end: m.index + m[0].length });
  }
  return out;
}

/**
 * Where to look in the passage: only the paragraph with the evidence for TRUE /
 * FALSE, YES / NO and gap-filling questions, three paragraphs in a row for the others. Null =
 * show the whole passage (the task needs it, or the evidence was not found).
 */
export function passageFocus(q: {
  passage: string;
  evidence: string;
  instruction: string;
  options: string;
  expected: string | string[];
  questionNumber: number;
}): PassageFocus | null {
  const kind = redoAnswerKind(q.expected, q.options, q.instruction);
  const trueFalse = kind === "tfng" || kind === "yng";
  if (!trueFalse && (!q.instruction.trim() || NEEDS_WHOLE_PASSAGE.test(q.instruction))) return null;
  const oneParagraph = trueFalse || GAP_FILL.test(q.instruction);

  const evidence = wordsOf(q.evidence);
  if (evidence.length < 3) return null;
  const words = wordsOf(q.passage);
  // The whole quote first, then only its opening words (quotes are sometimes trimmed).
  let size = evidence.length;
  let first = findRun(words, evidence);
  if (first < 0) {
    size = Math.min(8, evidence.length);
    first = findRun(words, evidence.slice(0, size));
  }
  if (first < 0) return null;
  let last = first + size - 1;
  if (size < evidence.length) {
    const tail = evidence.slice(-8);
    const at = findRun(words, tail, first);
    if (at >= 0) last = at + tail.length - 1;
  }

  const paragraphs = paragraphsOf(q.passage);
  const holding = (at: number) => paragraphs.findIndex((p) => p.start <= at && at < p.end);
  let from = holding(words[first].at);
  let to = holding(words[last].at);
  if (from < 0 || to < from) return null;

  if (!oneParagraph) {
    // The evidence is not always in the middle one, so its place is no hint.
    const extra = Math.max(0, 3 - (to - from + 1));
    const before = extra ? q.questionNumber % (extra + 1) : 0;
    const count = to - from + 1 + extra;
    from = Math.max(0, Math.min(from - before, paragraphs.length - count));
    to = Math.min(paragraphs.length - 1, from + count - 1);
  }
  if (from === 0 && to === paragraphs.length - 1) return null;
  return { start: paragraphs[from].start, end: paragraphs[to].end };
}
