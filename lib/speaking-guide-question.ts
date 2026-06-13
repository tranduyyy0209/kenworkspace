import type { SpeakingPart } from "@/lib/ielts-speaking-feedback";

/** First line / cue topic for display in the guide panel. */
export function formatGuideQuestionText(
  questionText: string,
  part: SpeakingPart,
): string {
  const lines = questionText
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  if (part === "2") {
    const describe = lines.find((l) => /^describe\b/i.test(l));
    if (describe) {
      return describe.replace(/\.$/, "").trim();
    }
  }

  const first = lines[0] ?? questionText;
  return first.replace(/\s*\[[^\]]*\]\s*/g, " ").replace(/\s+/g, " ").trim();
}
