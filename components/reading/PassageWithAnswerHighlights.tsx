"use client";

import { useMemo } from "react";

const SKIP_ANSWERS = new Set([
  "TRUE",
  "FALSE",
  "NOT GIVEN",
  "YES",
  "NO",
  "A",
  "B",
  "C",
  "D",
  "E",
  "F",
  "G",
  "H",
  "i",
  "ii",
  "iii",
  "iv",
  "v",
  "vi",
  "vii",
]);

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function expandToSentence(
  text: string,
  start: number,
  end: number,
): { start: number; end: number } {
  let s = start;
  let e = end;
  const before = text.slice(0, start);
  const sentenceStarts = [
    before.lastIndexOf(". "),
    before.lastIndexOf("! "),
    before.lastIndexOf("? "),
    before.lastIndexOf(".\n"),
    before.lastIndexOf("!\n"),
    before.lastIndexOf("?\n"),
    before.lastIndexOf("\n\n"),
  ].filter((i) => i >= 0);
  if (sentenceStarts.length > 0) {
    s = Math.max(...sentenceStarts) + 2;
  }
  const after = text.slice(end);
  const delimiters: Array<{ idx: number; len: number }> = [
    ". ",
    "! ",
    "? ",
    ".\n",
    "!\n",
    "?\n",
  ].map((d) => ({ idx: after.indexOf(d), len: d.length }));
  const paraBreak = after.indexOf("\n\n");
  if (paraBreak >= 0) delimiters.push({ idx: paraBreak, len: 1 });
  const sentenceEnds = delimiters
    .filter((x) => x.idx >= 0)
    .map((x) => end + x.idx + x.len);
  if (sentenceEnds.length > 0) {
    e = Math.min(...sentenceEnds);
  } else {
    e = text.length;
  }
  return { start: s, end: e };
}

function rangesOverlap(
  a: { start: number; end: number },
  b: { start: number; end: number },
): boolean {
  return a.start < b.end && b.start < a.end;
}

function scoreMatchContext(
  passage: string,
  start: number,
  end: number,
  locator?: string,
): number {
  if (!locator?.trim()) return 0;
  const window = passage
    .slice(Math.max(0, start - 140), Math.min(passage.length, end + 140))
    .toLowerCase();
  const terms = locator.toLowerCase().match(/[a-z0-9]{4,}/g) ?? [];
  let score = 0;
  for (const term of terms) {
    if (window.includes(term)) score += term.length;
  }
  return score;
}

function findAllMatches(passage: string, answer: string): Array<{ start: number; end: number }> {
  const esc = escapeRegex(answer);
  const re = new RegExp(`\\b${esc}\\b`, "gi");
  const out: Array<{ start: number; end: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(passage)) !== null) {
    out.push({ start: m.index, end: m.index + m[0].length });
  }
  return out;
}

function getAnswerHighlights(
  passage: string,
  correctAnswers: Record<number, string | string[]>,
  partStart: number,
  partCount: number,
  locators: Record<number, string>,
  expandToFullSentence: boolean,
): Array<{ start: number; end: number; qNums: number[] }> {
  const used: Array<{ start: number; end: number }> = [];
  const result: Array<{ start: number; end: number; qNums: number[] }> = [];

  for (let i = 0; i < partCount; i++) {
    const qNum = partStart + i;
    const ans = correctAnswers[qNum];
    if (!ans || Array.isArray(ans)) continue;
    const answer = String(ans).trim();
    if (!answer || SKIP_ANSWERS.has(answer)) continue;

    const matches = findAllMatches(passage, answer);
    if (matches.length === 0) continue;

    const locator = locators[qNum];
    let best: { start: number; end: number } | null = null;
    let bestScore = -1;

    for (const m of matches) {
      const expanded = expandToFullSentence
        ? expandToSentence(passage, m.start, m.end)
        : m;
      if (used.some((u) => rangesOverlap(u, expanded))) continue;

      const ctxScore = scoreMatchContext(
        passage,
        expanded.start,
        expanded.end,
        locator,
      );
      const tieBreak = -expanded.start;
      const total = ctxScore * 1000 + tieBreak;
      if (total > bestScore) {
        bestScore = total;
        best = expanded;
      }
    }

    if (!best) continue;
    used.push(best);
    result.push({ start: best.start, end: best.end, qNums: [qNum] });
  }

  result.sort((a, b) => a.start - b.start);
  return result;
}

export function PassageWithAnswerHighlights({
  content,
  correctAnswers,
  partStart,
  partCount,
  submitted,
  answerLocators = {},
}: {
  content: string;
  correctAnswers?: Record<number, string | string[]>;
  partStart: number;
  partCount: number;
  submitted: boolean;
  answerLocators?: Record<number, string>;
}) {
  const parts = useMemo(() => {
    if (
      !submitted ||
      !correctAnswers ||
      !content ||
      Object.keys(correctAnswers).length === 0
    ) {
      return [{ text: content, highlight: false as const }];
    }
    const ranges = getAnswerHighlights(
      content,
      correctAnswers,
      partStart,
      partCount,
      answerLocators,
      true,
    );
    if (ranges.length === 0) {
      return [{ text: content, highlight: false as const }];
    }
    const result: Array<
      | { text: string; highlight: false }
      | { text: string; highlight: true; qNum: number }
    > = [];
    let pos = 0;
    for (const r of ranges) {
      if (r.start > pos) {
        result.push({ text: content.slice(pos, r.start), highlight: false });
      }
      result.push({
        text: content.slice(r.start, r.end),
        highlight: true,
        qNum: r.qNums[0]!,
      });
      pos = r.end;
    }
    if (pos < content.length) {
      result.push({ text: content.slice(pos), highlight: false });
    }
    return result;
  }, [content, correctAnswers, partStart, partCount, submitted, answerLocators]);

  return (
    <>
      {parts.map((p, i) =>
        p.highlight ? (
          <span key={i} className="inline">
            <mark
              className="rounded-sm bg-emerald-200/95 px-1 py-0.5 font-medium text-emerald-950 ring-1 ring-emerald-400/60 dark:bg-emerald-500/35 dark:text-emerald-50 dark:ring-emerald-400/50"
              id={`reading-answer-${p.qNum}`}
            >
              {p.text}
            </mark>
            <span
              className="ml-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-600 px-1 text-[11px] font-bold text-white shadow-sm dark:bg-emerald-500"
              aria-hidden
            >
              {p.qNum}
            </span>
          </span>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}
