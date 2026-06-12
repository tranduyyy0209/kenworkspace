export type EvidenceMatchQuality = "exact" | "normalized" | "flexible" | "prefix";

export type EvidenceHighlightRange = {
  start: number;
  end: number;
  qNum: number;
  evidenceText: string;
  quality: EvidenceMatchQuality;
};

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function wordPattern(word: string): string {
  return escapeRegex(word).replace(/'/g, "[''\u2018\u2019\u201A\u201B\u2032\u0060]");
}

/** Normalize for fuzzy passage matching (ignore most punctuation). */
export function normalizeEvidenceText(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u2018\u2019\u201A\u201B\u2032\u0060]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F\u2033]/g, '"')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function rangesOverlap(
  a: { start: number; end: number },
  b: { start: number; end: number },
): boolean {
  return a.start < b.end && b.start < a.end;
}

function findNormalizedRange(
  passage: string,
  evidence: string,
): { start: number; end: number } | null {
  const words = normalizeEvidenceText(evidence)
    .split(" ")
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
  if (words.length < 3) return null;

  let searchFrom = 0;
  let firstStart = -1;
  let lastEnd = -1;

  for (const word of words) {
    const re = new RegExp(wordPattern(word), "iu");
    const slice = passage.slice(searchFrom);
    const match = slice.match(re);
    if (!match || match.index == null) return null;
    const absStart = searchFrom + match.index;
    const absEnd = absStart + match[0].length;
    if (firstStart < 0) firstStart = absStart;
    lastEnd = absEnd;
    searchFrom = absEnd;
  }

  if (firstStart < 0 || lastEnd <= firstStart) return null;
  return { start: firstStart, end: lastEnd };
}

const STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "but",
  "in",
  "on",
  "at",
  "to",
  "for",
  "of",
  "by",
  "from",
  "as",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "being",
  "which",
  "that",
  "this",
  "with",
  "it",
  "its",
  "their",
  "they",
  "them",
  "have",
  "has",
  "had",
]);

function significantWords(text: string): string[] {
  return normalizeEvidenceText(text)
    .split(" ")
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
}

function findFlexibleWordRange(
  passage: string,
  evidence: string,
): { start: number; end: number } | null {
  const words = significantWords(evidence);
  if (words.length < 3) return null;

  const pattern = words.map((w) => wordPattern(w)).join("[\\s\\S]{0,32}?");
  const re = new RegExp(pattern, "iu");
  const match = passage.match(re);
  if (!match || match.index == null) return null;
  return { start: match.index, end: match.index + match[0].length };
}

/**
 * Locate engnovate `result.explanation` excerpt inside passage text.
 * Uses exact → normalized → flexible word chain matching only.
 */
export function findEvidenceRangeInPassage(
  passage: string,
  evidenceText: string,
  allowPrefix = true,
): { start: number; end: number; quality: EvidenceMatchQuality } | null {
  const evidence = evidenceText.trim();
  if (!evidence || evidence.length < 6) return null;

  const lowerPassage = passage.toLowerCase();
  const lowerEvidence = evidence.toLowerCase();
  const exactIdx = lowerPassage.indexOf(lowerEvidence);
  if (exactIdx >= 0) {
    return {
      start: exactIdx,
      end: exactIdx + evidence.length,
      quality: "exact",
    };
  }

  const normalized = findNormalizedRange(passage, evidence);
  if (normalized) {
    return { ...normalized, quality: "normalized" };
  }

  const flexible = findFlexibleWordRange(passage, evidence);
  if (flexible) {
    return { ...flexible, quality: "flexible" };
  }

  const firstLine = evidence.split("\n").map((l) => l.trim()).find(Boolean);
  if (firstLine && firstLine !== evidence) {
    return findEvidenceRangeInPassage(passage, firstLine, allowPrefix);
  }

  if (allowPrefix) {
    const minLen = Math.max(18, Math.floor(evidence.length * 0.65));
    for (let len = evidence.length - 4; len >= minLen; len -= 4) {
      const prefix = evidence.slice(0, len).trim();
      if (prefix.length < minLen) break;
      const hit = findEvidenceRangeInPassage(passage, prefix, false);
      if (hit) return { ...hit, quality: "prefix" };
    }
  }

  return null;
}

export function getEvidenceHighlightsForPart(
  passage: string,
  evidenceByQuestion: Record<number, string>,
  partStart: number,
  partCount: number,
): EvidenceHighlightRange[] {
  const used: Array<{ start: number; end: number }> = [];
  const result: EvidenceHighlightRange[] = [];

  for (let i = 0; i < partCount; i += 1) {
    const qNum = partStart + i;
    const evidenceText = evidenceByQuestion[qNum]?.trim();
    if (!evidenceText) continue;

    const hit = findEvidenceRangeInPassage(passage, evidenceText);
    if (!hit) continue;

    const range = { start: hit.start, end: hit.end };
    if (used.some((u) => rangesOverlap(u, range))) continue;

    used.push(range);
    result.push({
      ...range,
      qNum,
      evidenceText,
      quality: hit.quality,
    });
  }

  result.sort((a, b) => a.start - b.start);
  return result;
}

import type { ParsedExplanation } from "@/lib/ielts-explanation/types";

export function buildEvidenceByQuestionFromResults(
  results: Record<number, { explanation?: ParsedExplanation }>,
): Record<number, string> {
  const out: Record<number, string> = {};
  for (const [key, row] of Object.entries(results)) {
    const text =
      row.explanation?.evidenceText ??
      row.explanation?.passageExplanation ??
      row.explanation?.raw;
    if (text?.trim()) out[Number(key)] = text.trim();
  }
  return out;
}
