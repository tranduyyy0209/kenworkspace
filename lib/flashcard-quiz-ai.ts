/** AI-generated practice questions for one flashcard. */

export type QuizFeedbackReason =
  | "category"
  | "collocation"
  | "grammar"
  | "unnatural";

export type AiQuizOption = {
  id: string;
  label: string;
  /** Short feedback after answer (concrete reason in this sentence). */
  explanation?: string;
  /** One-line gloss shown above the reason (wrong options). */
  feedbackGloss?: string;
  /** Extra detail when learner taps "Why?". */
  explanationDetail?: string;
  /** Substring of `label` to highlight when the option is wrong. */
  wrongHighlight?: string;
  /** Pattern / similar phrases (usually on the correct option). */
  microTip?: string;
  reasonType?: QuizFeedbackReason;
};

export type AiContextQuestion = {
  type: "context";
  prompt: string;
  sentence: string;
  highlight: string;
  options: AiQuizOption[];
  correctId: string;
  /** Shown after answering — reading skill, not just definition. */
  contextClue?: string;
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
    "quiz-v19",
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
