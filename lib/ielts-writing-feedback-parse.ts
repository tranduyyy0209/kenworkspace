import type { WritingFeedbackResult } from "@/lib/ielts-writing-feedback";

export function parseStoredWritingFeedback(
  raw: unknown,
): WritingFeedbackResult | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (
    !o.criteria ||
    typeof o.criteria !== "object" ||
    !("task_achievement" in (o.criteria as object))
  ) {
    return null;
  }
  if (typeof o.overall_band !== "number") return null;
  return raw as WritingFeedbackResult;
}
