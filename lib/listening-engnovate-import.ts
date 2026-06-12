import type { EngnovateListeningEvidenceRow } from "./engnovate-listening-generated/evidence";
import type { ListeningAnswer } from "./listening-data";
import { parseEngnovateListeningCorrectAnswer } from "./listening-answer-store";

export type EngnovateListeningLearnerResultItem = {
  your_answer?: string;
  correct_answer?: string;
  is_correct?: boolean;
  explanation?: string;
};

export type EngnovateListeningLearnerResults = {
  correct_answer_count?: number;
  results: EngnovateListeningLearnerResultItem[];
};

function normalizeStoredCorrectAnswer(value: ListeningAnswer): string[] {
  if (Array.isArray(value)) return value;
  if (!value) return [];
  return [value];
}

export function parseEngnovateListeningLearnerResults(
  payload: EngnovateListeningLearnerResults,
): Record<number, EngnovateListeningEvidenceRow> {
  if (!payload.results?.length) {
    throw new Error("learner_results has no results array.");
  }

  const imported: Record<number, EngnovateListeningEvidenceRow> = {};
  for (let i = 0; i < payload.results.length; i += 1) {
    const item = payload.results[i];
    const questionNumber = i + 1;
    const parsed = parseEngnovateListeningCorrectAnswer(item.correct_answer ?? "");
    const evidence = item.explanation?.trim();
    imported[questionNumber] = {
      correctAnswer: normalizeStoredCorrectAnswer(parsed),
      ...(evidence ? { evidence } : {}),
    };
  }
  return imported;
}

export function parseEngnovateListeningLearnerResultsJson(
  raw: unknown,
): Record<number, EngnovateListeningEvidenceRow> {
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid JSON: expected an object.");
  }
  const obj = raw as Record<string, unknown>;
  if (Array.isArray(obj.results)) {
    return parseEngnovateListeningLearnerResults({
      results: obj.results as EngnovateListeningLearnerResultItem[],
      correct_answer_count:
        typeof obj.correct_answer_count === "number"
          ? obj.correct_answer_count
          : undefined,
    });
  }
  if (Array.isArray(raw)) {
    return parseEngnovateListeningLearnerResults({
      results: raw as EngnovateListeningLearnerResultItem[],
    });
  }
  throw new Error('Invalid JSON: expected { results: [...] } or a results array.');
}
