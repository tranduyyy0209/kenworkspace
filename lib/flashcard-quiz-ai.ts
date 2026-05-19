/** AI-generated practice questions for one flashcard. */

export type AiQuizOption = {
  id: string;
  label: string;
  /** Shown after the learner picks an answer (why right or wrong). */
  explanation?: string;
};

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
  /** Legacy MC distractors; omitted when using typed gap in practice. */
  options: AiQuizOption[];
  correctId: string;
};

export type AiOrderQuestion = {
  type: "order";
  prompt: string;
  phrase: string;
  /** Shuffled chips in the word bank (includes distractors). */
  bank: string[];
  correctTokens: string[];
};

export type PassageClozeBlank = {
  id: string;
  options: AiQuizOption[];
  correctId: string;
};

export type AiPassageClozeQuestion = {
  type: "passage";
  instruction: string;
  title?: string;
  /** Use {{1}}, {{2}}, … placeholders matching blank ids. */
  passage: string;
  blanks: PassageClozeBlank[];
};

export type AiCardQuiz = {
  context: AiContextQuestion | null;
  sentence: AiSentencePickQuestion | null;
  gap: AiGapQuestion | null;
  order: AiOrderQuestion | null;
  passage: AiPassageClozeQuestion | null;
};

export type DrillStepKind =
  | "context"
  | "sentence"
  | "gap"
  | "order"
  | "passage";

export function cardQuizContentKey(card: {
  word: string;
  definition: string;
  example: string;
  partOfSpeech?: string;
}): string {
  // Bump when quiz shape/rules change (e.g. sentence pick distractors).
  return [
    card.word,
    card.definition,
    card.example,
    card.partOfSpeech ?? "",
    "quiz-v14",
  ].join("\n");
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
