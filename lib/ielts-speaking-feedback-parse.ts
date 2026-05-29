import type { SpeakingFeedbackResult } from "@/lib/ielts-speaking-feedback";

export function parseStoredSpeakingFeedback(
  raw: unknown,
): SpeakingFeedbackResult | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (
    !o.criteria ||
    typeof o.criteria !== "object" ||
    !("fluency_coherence" in (o.criteria as object))
  ) {
    return null;
  }
  if (typeof o.overall_band !== "number") return null;
  return raw as SpeakingFeedbackResult;
}
