import { normalizeListeningAnswer } from "@/lib/listening-utils";
import { formatCorrectAnswer } from "@/lib/ielts-utils";
import type { PartContentMap } from "@/lib/listening-part-content";
import { getChooseTwoBlocksForPart } from "@/lib/listening-part-content-utils";

export type ChooseTwoPair = readonly [number, number];

function normalizeLetter(raw: string): string {
  return raw.trim().toUpperCase();
}

function sameLetterSet(a: string[], b: string[]): boolean {
  const sa = a.map(normalizeLetter).sort();
  const sb = b.map(normalizeLetter).sort();
  return sa.length === sb.length && sa.every((v, i) => v === sb[i]);
}

function isSingleLetterOptions(values: string[]): boolean {
  return values.every((v) => /^[A-Za-z]$/.test(v.trim()));
}

function pairKey(a: number, b: number): string {
  return `${Math.min(a, b)}:${Math.max(a, b)}`;
}

/** From part UI (ChooseTwoSection blocks) — authoritative for which qNums are paired. */
export function collectChooseTwoPairsFromPartContent(
  partContent: PartContentMap | null | undefined,
): ChooseTwoPair[] {
  if (!partContent) return [];
  const pairs: ChooseTwoPair[] = [];
  for (const part of [2, 3] as const) {
    for (const block of getChooseTwoBlocksForPart(partContent, part) ?? []) {
      if (block.qNums.length >= 2) {
        pairs.push([block.qNums[0], block.qNums[1]]);
      }
    }
  }
  return pairs;
}

/** Consecutive questions sharing the same A–E letter set in the answer key. */
export function detectListeningChooseTwoPairs(
  correctAnswers: Record<number, string | string[]>,
): ChooseTwoPair[] {
  const keys = Object.keys(correctAnswers)
    .map(Number)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const pairs: ChooseTwoPair[] = [];
  const used = new Set<number>();

  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (b !== a + 1 || used.has(a) || used.has(b)) continue;
    const ea = correctAnswers[a];
    const eb = correctAnswers[b];
    if (!Array.isArray(ea) || !Array.isArray(eb)) continue;
    if (!sameLetterSet(ea, eb) || !isSingleLetterOptions(ea)) continue;
    pairs.push([a, b]);
    used.add(a);
    used.add(b);
  }
  return pairs;
}

export function resolveListeningChooseTwoPairs(
  correctAnswers: Record<number, string | string[]>,
  fromPartContent?: ChooseTwoPair[],
): ChooseTwoPair[] {
  const seen = new Set<string>();
  const out: ChooseTwoPair[] = [];
  for (const [a, b] of [...(fromPartContent ?? []), ...detectListeningChooseTwoPairs(correctAnswers)]) {
    const key = pairKey(a, b);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push([a, b]);
  }
  return out;
}

function getPairForQuestion(
  qNum: number,
  pairs: ChooseTwoPair[],
): ChooseTwoPair | null {
  return pairs.find(([a, b]) => a === qNum || b === qNum) ?? null;
}

export function correctLettersForChooseTwoPair(
  correctAnswers: Record<number, string | string[]>,
  primary: number,
  secondary: number,
): string[] {
  const rawA = correctAnswers[primary];
  if (Array.isArray(rawA) && isSingleLetterOptions(rawA.map(String))) {
    return rawA.map((l) => normalizeLetter(String(l)));
  }
  const letters = new Set<string>();
  for (const raw of [rawA, correctAnswers[secondary]]) {
    if (Array.isArray(raw)) {
      for (const l of raw) {
        const n = normalizeLetter(String(l));
        if (n) letters.add(n);
      }
    } else if (typeof raw === "string" && raw.trim()) {
      letters.add(normalizeLetter(raw));
    }
  }
  return [...letters].sort();
}

/** IELTS: each correct letter counts once across the two boxes (order-free). */
export function scoreListeningChooseTwoPair(
  answers: Record<number, string>,
  correctLetters: string[],
  primary: number,
  secondary: number,
): { primaryCorrect: boolean; secondaryCorrect: boolean } {
  const available = [...correctLetters];
  const slots = [answers[primary] ?? "", answers[secondary] ?? ""];
  const results: boolean[] = [];

  for (const raw of slots) {
    const letter = normalizeLetter(raw);
    if (!letter) {
      results.push(false);
      continue;
    }
    const idx = available.findIndex((c) => c === letter);
    if (idx >= 0) {
      results.push(true);
      available.splice(idx, 1);
    } else {
      results.push(false);
    }
  }

  return {
    primaryCorrect: results[0] ?? false,
    secondaryCorrect: results[1] ?? false,
  };
}

export function isListeningQuestionCorrect(
  qNum: number,
  answers: Record<number, string>,
  correctAnswers: Record<number, string | string[]>,
  chooseTwoPairs?: ChooseTwoPair[],
): boolean {
  const pairs = resolveListeningChooseTwoPairs(correctAnswers, chooseTwoPairs);
  const pair = getPairForQuestion(qNum, pairs);
  if (pair) {
    const [primary, secondary] = pair;
    const letters = correctLettersForChooseTwoPair(
      correctAnswers,
      primary,
      secondary,
    );
    if (letters.length >= 2) {
      const scored = scoreListeningChooseTwoPair(
        answers,
        letters,
        primary,
        secondary,
      );
      return qNum === primary ? scored.primaryCorrect : scored.secondaryCorrect;
    }
  }

  const expected = correctAnswers[qNum];
  if (expected === undefined) return false;
  const userAnswer = normalizeListeningAnswer(answers[qNum] ?? "");
  if (Array.isArray(expected)) {
    return expected.some(
      (item) => normalizeListeningAnswer(String(item)) === userAnswer,
    );
  }
  return normalizeListeningAnswer(String(expected)) === userAnswer;
}

export function computeListeningCorrectCount(
  answers: Record<number, string>,
  correctAnswers: Record<number, string | string[]>,
  chooseTwoPairs?: ChooseTwoPair[],
): number {
  const pairs = resolveListeningChooseTwoPairs(correctAnswers, chooseTwoPairs);
  const inPair = new Set(pairs.flat());
  let count = 0;

  for (const [primary, secondary] of pairs) {
    const letters = correctLettersForChooseTwoPair(
      correctAnswers,
      primary,
      secondary,
    );
    if (letters.length < 2) continue;
    const scored = scoreListeningChooseTwoPair(
      answers,
      letters,
      primary,
      secondary,
    );
    if (scored.primaryCorrect) count += 1;
    if (scored.secondaryCorrect) count += 1;
  }

  for (const key of Object.keys(correctAnswers)) {
    const qNum = Number(key);
    if (!Number.isFinite(qNum) || inPair.has(qNum)) continue;
    if (isListeningQuestionCorrect(qNum, answers, correctAnswers, pairs)) {
      count += 1;
    }
  }

  return count;
}

export function formatListeningResultCorrectAnswer(
  qNum: number,
  ans: string | string[],
  correctAnswers: Record<number, string | string[]>,
  chooseTwoPairs?: ChooseTwoPair[],
): string {
  const pairs = resolveListeningChooseTwoPairs(correctAnswers, chooseTwoPairs);
  const pair = getPairForQuestion(qNum, pairs);
  if (pair) {
    const [primary, secondary] = pair;
    const letters = correctLettersForChooseTwoPair(
      correctAnswers,
      primary,
      secondary,
    );
    if (letters.length >= 2) {
      return letters.join(" or ");
    }
  }
  return formatCorrectAnswer(ans);
}

/** @deprecated Use resolveListeningChooseTwoPairs + getPairForQuestion. */
export function getListeningChooseTwoPairForQuestion(
  qNum: number,
  correctAnswers: Record<number, string | string[]>,
): ChooseTwoPair | null {
  return getPairForQuestion(
    qNum,
    resolveListeningChooseTwoPairs(correctAnswers),
  );
}
