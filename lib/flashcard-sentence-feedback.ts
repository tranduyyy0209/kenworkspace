export type SentenceCheckStatus = "good" | "minor" | "wrong";

export type SentenceCheckResult = {
  status: SentenceCheckStatus;
  headline: string;
  corrected: string;
  /** @deprecated use status === "good" */
  overallOk: boolean;
};

export function sentenceCheckCountsAsDone(status: SentenceCheckStatus): boolean {
  return status === "good" || status === "minor";
}

/** Map legacy stored feedback (paragraph era) to structured UI. */
export function normalizeSentenceFeedback(
  raw: {
    status?: string;
    headline?: string;
    feedback?: string;
    corrected?: string;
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
      overallOk: raw.status === "good",
    };
  }

  const overallOk = raw.overallOk === true;
  const text = (raw.feedback ?? raw.headline ?? "").trim();
  return {
    status: overallOk ? "good" : "minor",
    headline: text.slice(0, 120) || "Needs a small fix.",
    corrected: (raw.corrected ?? "").trim(),
    overallOk,
  };
}
