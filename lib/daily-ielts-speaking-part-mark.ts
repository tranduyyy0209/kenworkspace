import type { SpeakingPart } from "@/lib/ielts-speaking-storage";

/** `cam:<set>:<test>:p<part>:q<n>` → its Cambridge test and part. */
export function parseCamQuestionMeta(questionId: string): {
  setId: string;
  testId: string;
  part: SpeakingPart;
} | null {
  const m = questionId.match(/^cam:([^:]+):([^:]+):p([123]):q\d+$/);
  if (!m) return null;
  const part = m[3];
  if (part !== "1" && part !== "2" && part !== "3") return null;
  return { setId: m[1]!, testId: m[2]!, part };
}
