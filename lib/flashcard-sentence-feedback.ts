import { sentencesMatchForSuggestion } from "@/lib/sentence-suggestion-match";

export type SentenceCheckStatus = "good" | "minor" | "wrong";

export type SentenceCheckResult = {
  status: SentenceCheckStatus;
  headline: string;
  corrected: string;
  /** Spelling / punctuation fixes (empty when none). */
  spelling: string;
  /** Grammar / phrasing fixes (empty when none). */
  grammar: string;
  /** Short collocation / usage note (empty when good). */
  tip: string;
  /** @deprecated use status === "good" */
  overallOk: boolean;
};

/** Practice write step may advance only on a fully correct sentence. */
/**
 * The point of the exercise is using the target word correctly: "minor"
 * (word used right, small grammar/spelling slips) passes too and still shows
 * the corrections. Only "wrong" (word misused / missing) asks for a retry.
 */
export function sentenceCheckPassesPractice(status: SentenceCheckStatus): boolean {
  return status === "good" || status === "minor";
}

/**
 * When the learner submits the model's suggested fix (click or re-check),
 * treat as pass even if the checker would nitpick again (non-deterministic LLM).
 */
export function honorAppliedModelCorrection(
  sentence: string,
  expectedCorrection: string | undefined,
  result: SentenceCheckResult,
): SentenceCheckResult {
  const expected = (expectedCorrection ?? "").trim();
  if (!expected || result.status === "good") return result;
  if (!sentencesMatchForSuggestion(sentence, expected)) return result;
  return {
    ...result,
    status: "good",
    overallOk: true,
    headline: "Nice — you used the suggested fix.",
    tip: "",
    spelling: "",
    grammar: "",
    corrected: expected,
  };
}

/** @deprecated Use {@link sentenceCheckPassesPractice}. */
export function sentenceCheckCountsAsDone(status: SentenceCheckStatus): boolean {
  return sentenceCheckPassesPractice(status);
}

/** Map legacy stored feedback (paragraph era) to structured UI. */
export function normalizeSentenceFeedback(
  raw: {
    status?: string;
    headline?: string;
    tip?: string;
    feedback?: string;
    corrected?: string;
    spelling?: string;
    grammar?: string;
    overallOk?: boolean;
  } | null,
): SentenceCheckResult | null {
  if (!raw) return null;

  if (
    raw.status === "good" ||
    raw.status === "minor" ||
    raw.status === "wrong"
  ) {
    return {
      status: raw.status,
      headline: (raw.headline ?? "").trim() || "—",
      corrected: (raw.corrected ?? "").trim(),
      spelling: (raw.spelling ?? "").trim(),
      grammar: (raw.grammar ?? "").trim(),
      tip: (raw.tip ?? "").trim(),
      overallOk: raw.status === "good",
    };
  }

  const overallOk = raw.overallOk === true;
  const text = (raw.feedback ?? raw.headline ?? "").trim();
  return {
    status: overallOk ? "good" : "minor",
    headline: text.slice(0, 120) || "Needs a small fix.",
    corrected: (raw.corrected ?? "").trim(),
    spelling: "",
    grammar: "",
    tip: "",
    overallOk,
  };
}
