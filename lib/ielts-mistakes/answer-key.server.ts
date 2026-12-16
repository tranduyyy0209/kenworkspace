import "server-only";
import { getListeningTest } from "@/lib/listening-data";
import { resolveReadingCorrectAnswers } from "@/lib/reading-correct-answers";
import type { IeltsMistakeSkill } from "@/lib/ielts-mistakes/types";

type AnswerKey = Record<number, string | string[]>;

const cache = new Map<string, AnswerKey | null>();

/** Correct answers for one Cambridge test, or null when the app has no key for it. */
export function answerKeyFor(
  skill: IeltsMistakeSkill,
  setId: string,
  testId: string,
): AnswerKey | null {
  if (skill !== "reading" && skill !== "listening") return null;
  const key = `${skill}|${setId}|${testId}`;
  if (cache.has(key)) return cache.get(key)!;
  let answers: AnswerKey | null = null;
  try {
    if (skill === "reading") {
      answers = resolveReadingCorrectAnswers(setId, testId) ?? null;
    } else {
      answers = (getListeningTest(setId, testId)?.correctAnswers as AnswerKey | undefined) ?? null;
    }
  } catch (e) {
    console.warn("[ielts-mistakes] answer key failed", key, e);
    answers = null;
  }
  if (answers && Object.keys(answers).length === 0) answers = null;
  cache.set(key, answers);
  return answers;
}

function hasAnswer(v: string | string[] | undefined): boolean {
  if (v == null) return false;
  return Array.isArray(v) ? v.some((x) => String(x).trim()) : String(v).trim().length > 0;
}

/** True when every listed question has a correct answer in the app, so it can be redone. */
export function canRedoQuestions(
  skill: IeltsMistakeSkill,
  setId: string | null,
  testId: string | null,
  questionNumbers: number[],
): boolean {
  if (!setId || !testId || questionNumbers.length === 0) return false;
  const key = answerKeyFor(skill, setId, testId);
  if (!key) return false;
  return questionNumbers.every((q) => hasAnswer(key[q]));
}
