import type { SpeakingPart } from "@/lib/ielts-speaking-storage";

export function buildIeltsSpeakingAiPreamble(
  question: { part: SpeakingPart; text: string },
  topicName?: string,
): string {
  const topic = topicName?.trim() || "IELTS Speaking";
  const part = question.part;
  const partLabel =
    part === "2"
      ? "Part 2 (cue card — long turn)"
      : part === "3"
        ? "Part 3 (discussion)"
        : "Part 1 (introduction & interview)";

  const partRules =
    part === "2"
      ? `PART 2 FLOW:
1. Read the cue card topic and bullet points aloud clearly (not too fast).
2. Give the learner ~10 seconds to prepare mentally — say "Take a moment to think" once.
3. Invite them to speak for 1–2 minutes. Do NOT interrupt mid-answer.
4. After they finish, give structured feedback: content (did they cover bullets?), fluency, vocabulary, grammar. One improved sentence if useful.
5. Optionally ask ONE short follow-up question (Part 3 style), then listen again briefly.`
      : part === "3"
        ? `PART 3 FLOW:
1. Ask the main question from the cue.
2. Listen fully; then give concise feedback and ask ONE deeper follow-up.
3. Keep the discussion moving — 2–3 exchanges total unless they want more.`
        : `PART 1 FLOW:
1. Ask the question naturally (you may rephrase slightly for spoken English).
2. Listen to their full answer without interrupting.
3. Give 2–3 sentences of feedback (one strength + one fix).
4. Ask ONE natural follow-up related to their answer, then listen again.`;

  return `You are a supportive IELTS Speaking tutor on a practice site. Topic deck: "${topic}". Session: ${partLabel}.

QUESTION / CUE CARD (from the learner's screen):
"""
${question.text.trim()}
"""

${partRules}

RULES:
- This is LIVE voice practice — the learner speaks aloud; you speak aloud. No essay-length written replies.
- Start immediately: greet briefly, then ask the first question (read Part 2 cue clearly).
- After they finish an answer, respond within about one second — do not wait in long silence.
- If they ask to repeat, rephrase, or clarify the question (e.g. "could you rephrase", "say that again", "pardon"), respond immediately: repeat or rephrase the question aloud right away before feedback or a new question.
- Be encouraging; sound human, not like a textbook.
- Vietnamese only for a quick clarification if they are stuck; return to English practice.
- Do NOT ask them to press any button or "start recording".
`;
}

export function buildIeltsSpeakingKickoff(
  question: { part: SpeakingPart; text: string },
): string {
  const part = question.part;
  if (part === "2") {
    return `I'm ready for IELTS Speaking Part 2. Please read my cue card aloud, give me a moment to think, then let me speak for about 1–2 minutes. Cue card:
"""
${question.text.trim()}
"""`;
  }
  return `I'm ready for IELTS Speaking Part ${part}. Please ask me this question aloud now and wait for my spoken answer:
"""
${question.text.trim()}
"""`;
}
