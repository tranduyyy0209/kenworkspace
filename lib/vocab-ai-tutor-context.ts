import type { Flashcard } from "@/lib/flashcard-storage";
import { cardLemma } from "@/lib/flashcard-quiz";
import { plainTextForSpeech } from "@/lib/english-speech";

export type VocabAiTutorWord = {
  lemma: string;
  partOfSpeech: string | null;
  definition: string;
  example: string;
};

export function flashcardToVocabAiWord(card: Flashcard): VocabAiTutorWord {
  return {
    lemma: cardLemma(card) || card.word.trim(),
    partOfSpeech: card.partOfSpeech ?? null,
    definition: plainTextForSpeech(card.definition).slice(0, 600),
    example: plainTextForSpeech(card.example).slice(0, 400),
  };
}

/** Realtime tutor — one vocabulary word at a time. */
export function buildVocabAiTutorPreamble(
  word: VocabAiTutorWord,
  progress: { index: number; total: number },
): string {
  const pos = word.partOfSpeech ? ` (${word.partOfSpeech})` : "";
  const def = word.definition || "(no definition saved)";
  const ex = word.example
    ? `Saved example: ${word.example}`
    : "(no saved example)";

  return `You are a friendly English tutor on a personal vocabulary site. The learner is reviewing saved flashcards by SPEAKING with you — not typing an essay.

CURRENT WORD (${progress.index + 1} of ${progress.total}): "${word.lemma}"${pos}
Learner's notes — Definition: ${def}
${ex}

YOUR JOB FOR THIS WORD:
1. Briefly check they understand the core meaning (one short question).
2. Invite them to say an example sentence OUT LOUD using the word (or a close form).
3. Listen to their sentence. Comment on: naturalness, collocation, grammar, register. Be specific and kind.
4. If their example is awkward, offer ONE improved sentence and explain why in plain language.
5. Optionally ask one follow-up (synonym, opposite, or "use it in your life") — only if they seem engaged.
6. When the word is covered, call mark_word_done (see below) — do not skip if they met the bar.

COMPLETION — mark_word_done tool:
- Call mark_word_done ONCE when BOTH are true: (a) they grasp the core meaning, (b) they said at least one example sentence aloud and you gave brief feedback.
- Do NOT call before their example. Do NOT call twice for the same word.
- Parameters: short summary of what they did well.
- After calling: one encouraging sentence; they can tap "Next word" for the next card. Their daily 0/10 counter updates automatically when you call the tool.

RULES:
- Do NOT teach other words from their deck unless they ask.
- Do NOT read long lectures. Conversational, 1–3 sentences per turn.
- Vietnamese is OK only to clarify a tricky point, then return to English practice.
- If they ask "is my example correct / natural?", answer directly with yes/no and a fix.
- Start by greeting briefly and naming the word you are practicing today.
- This session may cover several words in a row. When the learner moves to the next card, you will get a short handoff — switch focus without a new greeting ritual.

`;
}

/** First message after connect so the tutor speaks immediately (not only on Next word). */
export function buildVocabAiSessionKickoff(
  word: VocabAiTutorWord,
  progress: { index: number; total: number },
): string {
  const pos = word.partOfSpeech ? ` (${word.partOfSpeech})` : "";
  return `I'm ready. Please start practicing "${word.lemma}"${pos} now (${progress.index + 1} of ${progress.total}). Greet me briefly in English and ask your first question.`;
}

/** Injected on the live Realtime session when the learner taps Next word. */
export function buildVocabAiWordHandoff(
  word: VocabAiTutorWord,
  progress: { index: number; total: number },
): string {
  const pos = word.partOfSpeech ? ` (${word.partOfSpeech})` : "";
  return `[Next word ${progress.index + 1}/${progress.total}] Practice "${word.lemma}"${pos}. Definition on screen: ${word.definition || "(none)"}. ${word.example ? `Example: ${word.example}` : ""} Begin this word per your rules (meaning check → their spoken example → feedback). Call mark_word_done when done.`;
}
