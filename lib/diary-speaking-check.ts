/** Extra system instructions when scoring a written diary Part 2 answer. */
export function buildDiaryPart2FeedbackExtraPrompt(locale: "en" | "vi"): string {
  const lang =
    locale === "vi"
      ? "Ghi chú bằng tiếng Việt (thuật ngữ IELTS giữ tiếng Anh khi tự nhiên)."
      : "Write feedback in English.";

  return `DIARY WRITING MODE (not a recording):
- The learner typed their Part 2 long turn in a diary. There is NO audio.
- Score content, structure (intro + each cue bullet + close), development, vocabulary, grammar, and coherence as for IELTS Speaking Part 2 — adapted for written English.
- Pronunciation: estimate conservatively from written form only; note this is text-based.
- improved_answer = a strong written Part 2 answer (~150–220 words), not spoken fillers.
- next_steps = tips for the next diary entry / rewrite, not "re-record".
${lang}`;
}

export function estimateDiarySpeakingDurationSec(wordCount: number): number {
  if (wordCount <= 0) return 45;
  return Math.max(45, Math.min(150, Math.round(wordCount / 2.2)));
}
