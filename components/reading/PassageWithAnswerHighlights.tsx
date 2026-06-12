"use client";

import { useMemo } from "react";
import {
  getEvidenceHighlightsForPart,
  type EvidenceHighlightRange,
} from "@/lib/reading-evidence-match";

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

type PassagePart =
  | { text: string; highlight: false }
  | {
      text: string;
      highlight: true;
      qNum: number;
      mode: "evidence" | "answer";
      isCorrect?: boolean;
    };

function buildHighlightedParts(
  content: string,
  ranges: Array<{ start: number; end: number; qNum: number; isCorrect?: boolean; mode: "evidence" | "answer" }>,
): PassagePart[] {
  if (ranges.length === 0) {
    return [{ text: content, highlight: false }];
  }

  const result: PassagePart[] = [];
  let pos = 0;
  for (const r of ranges) {
    if (r.start > pos) {
      result.push({ text: content.slice(pos, r.start), highlight: false });
    }
    result.push({
      text: content.slice(r.start, r.end),
      highlight: true,
      qNum: r.qNum,
      mode: r.mode,
      isCorrect: r.isCorrect,
    });
    pos = r.end;
  }
  if (pos < content.length) {
    result.push({ text: content.slice(pos), highlight: false });
  }
  return result;
}

export function PassageWithAnswerHighlights({
  content,
  correctAnswers,
  partStart,
  partCount,
  submitted,
  answerLocators = {},
  evidenceByQuestion = {},
  questionCorrectness = {},
}: {
  content: string;
  correctAnswers?: Record<number, string | string[]>;
  partStart: number;
  partCount: number;
  submitted: boolean;
  answerLocators?: Record<number, string>;
  /** Engnovate submit `result.explanation` excerpts keyed by question number. */
  evidenceByQuestion?: Record<number, string>;
  questionCorrectness?: Record<number, boolean | null>;
}) {
  const parts = useMemo(() => {
    if (!submitted || !content) {
      return [{ text: content, highlight: false as const }];
    }

    const hasEvidence = Object.keys(evidenceByQuestion).some((key) => {
      const qNum = Number(key);
      return (
        qNum >= partStart &&
        qNum < partStart + partCount &&
        Boolean(evidenceByQuestion[qNum]?.trim())
      );
    });

    if (hasEvidence) {
      const evidenceRanges: EvidenceHighlightRange[] = getEvidenceHighlightsForPart(
        content,
        evidenceByQuestion,
        partStart,
        partCount,
      );
      return buildHighlightedParts(
        content,
        evidenceRanges.map((r) => ({
          start: r.start,
          end: r.end,
          qNum: r.qNum,
          mode: "evidence" as const,
          isCorrect: questionCorrectness[r.qNum] ?? undefined,
        })),
      );
    }

    if (!correctAnswers || Object.keys(correctAnswers).length === 0) {
      return [{ text: content, highlight: false as const }];
    }

    const answerRanges = getAnswerHighlights(
      content,
      correctAnswers,
      partStart,
      partCount,
      answerLocators,
      true,
    );

    return buildHighlightedParts(
      content,
      answerRanges.map((r) => ({
        start: r.start,
        end: r.end,
        qNum: r.qNums[0]!,
        mode: "answer" as const,
      })),
    );
  }, [
    content,
    correctAnswers,
    partStart,
    partCount,
    submitted,
    answerLocators,
    evidenceByQuestion,
    questionCorrectness,
  ]);

  return (
    <>
      {parts.map((p, i) =>
        p.highlight ? (
          <span key={i} className="inline">
            <mark
              className={
                p.mode === "evidence"
                  ? "explanation-highlight ielts-reading-evidence-highlight"
                  : "rounded-sm bg-emerald-200/95 px-1 py-0.5 font-medium text-emerald-950 ring-1 ring-emerald-400/60 dark:bg-emerald-500/35 dark:text-emerald-50 dark:ring-emerald-400/50"
              }
              id={
                p.mode === "evidence"
                  ? `reading-evidence-${p.qNum}`
                  : `reading-answer-${p.qNum}`
              }
            >
              {p.text}
            </mark>
            <span
              className={`ielts-listening-explanation-number ielts-reading-explanation-number ${
                p.isCorrect === true
                  ? "transcript-badge-correct"
                  : p.isCorrect === false
                    ? "transcript-badge-wrong"
                    : ""
              }`}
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
