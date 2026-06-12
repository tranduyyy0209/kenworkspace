import { engnovateReadingAnswers } from "./engnovate-reading-generated/answers";
import { engnovateReadingEvidence } from "./engnovate-reading-generated/evidence";
import type { ReadingAnswer } from "./reading-data";

const READING_QUESTION_COUNT = 40;

export function readingTestKey(setId: string, testId: string): string {
  return `${setId}|${testId}`;
}

/** Evidence uses "A / B" for acceptable variants and choose-two letter pairs. */
export function parseEvidenceCorrectAnswer(raw: string): ReadingAnswer {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const parts = trimmed.split(" / ").map((part) => part.trim()).filter(Boolean);
  if (parts.length > 1) return parts;
  return trimmed;
}

function readBundledAnswer(
  raw: Record<number, string | string[]> | Record<string, string | string[]>,
  qNum: number,
): ReadingAnswer | undefined {
  const direct = raw[qNum as keyof typeof raw];
  if (direct !== undefined) return direct;
  const keyed = raw[String(qNum) as keyof typeof raw];
  if (keyed !== undefined) return keyed;
  return undefined;
}

export function resolveReadingCorrectAnswers(
  setId: string,
  testId: string,
): Record<number, ReadingAnswer> | undefined {
  const key = readingTestKey(setId, testId);
  const fromAnswers = engnovateReadingAnswers[key];
  const fromEvidence = engnovateReadingEvidence[key];

  if (!fromAnswers && !fromEvidence) {
    if (process.env.NODE_ENV === "development") {
      console.warn(
        `[reading] No correct answers for ${key} in answers.ts or evidence.ts`,
      );
    }
    return undefined;
  }

  const resolved: Record<number, ReadingAnswer> = {};
  for (let qNum = 1; qNum <= READING_QUESTION_COUNT; qNum += 1) {
    const primary = fromAnswers ? readBundledAnswer(fromAnswers, qNum) : undefined;
    if (primary !== undefined) {
      resolved[qNum] = primary;
      continue;
    }
    const evidenceAnswer = fromEvidence?.[qNum]?.correctAnswer;
    if (evidenceAnswer?.trim()) {
      resolved[qNum] = parseEvidenceCorrectAnswer(evidenceAnswer);
    }
  }

  if (Object.keys(resolved).length === 0) {
    if (process.env.NODE_ENV === "development") {
      console.warn(`[reading] No resolved correct answers for ${key}`);
    }
    return undefined;
  }

  return resolved;
}
