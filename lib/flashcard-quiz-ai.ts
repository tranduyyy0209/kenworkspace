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
  return [card.word, card.definition, card.example].join("\n");
}

export function aiContextDisplaySentence(q: AiContextQuestion): string {
  const h = q.highlight.trim();
  if (!h) return q.sentence;
  const idx = q.sentence.toLowerCase().indexOf(h.toLowerCase());
  if (idx === -1) return q.sentence;
  return (
    q.sentence.slice(0, idx) +
    `[${q.sentence.slice(idx, idx + h.length)}]` +
    q.sentence.slice(idx + h.length)
  );
}
