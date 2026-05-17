/** AI-generated practice questions for one flashcard. */

export type AiQuizOption = { id: string; label: string };

export type AiContextQuestion = {
  type: "context";
  prompt: string;
  sentence: string;
  highlight: string;
  options: AiQuizOption[];
  correctId: string;
};

export type AiSentencePickQuestion = {
  type: "sentence";
  prompt: string;
  lemma: string;
  options: AiQuizOption[];
  correctId: string;
};

export type AiGapQuestion = {
  type: "gap";
  prompt: string;
  before: string;
  after: string;
  /** Correct word/phrase for the blank (typed gap fill). */
  answer: string;
  /** Legacy MC distractors; optional for older cached quizzes. */
  options: AiQuizOption[];
  correctId: string;
};

export type AiCardQuiz = {
  context: AiContextQuestion | null;
  sentence: AiSentencePickQuestion | null;
  gap: AiGapQuestion | null;
};

export function cardQuizContentKey(card: {
  word: string;
  definition: string;
  example: string;
}): string {
  // Bump when quiz shape/rules change (e.g. sentence pick distractors).
  return [card.word, card.definition, card.example, "quiz-v3"].join("\n");
}

/** Strip markdown emphasis markers — UI highlights with [brackets], not **. */
export function stripMarkdownEmphasis(s: string): string {
  return s
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1");
}

export function aiContextDisplaySentence(q: AiContextQuestion): string {
  const sentence = stripMarkdownEmphasis(q.sentence.trim());
  const h = stripMarkdownEmphasis(q.highlight.trim());
  if (!h) return sentence;
  const idx = sentence.toLowerCase().indexOf(h.toLowerCase());
  if (idx === -1) return sentence;
  return (
    sentence.slice(0, idx) +
    `[${sentence.slice(idx, idx + h.length)}]` +
    sentence.slice(idx + h.length)
  );
}
