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
export function sentenceCheckPassesPractice(status: SentenceCheckStatus): boolean {
  return status === "good";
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
