export type ParsedExplanation = {
  questionNumber?: number;
  answer?: string;
  /** Short engnovate submit excerpt used for passage highlight matching. */
  evidenceText?: string;
  passageExplanation?: string;
  answerExplanation?: string;
  reasonForCorrectness?: string;
  whyOthersWrong?: string;
  evidenceQuotes?: string[];
  raw?: string;
};

export type ExplanationFetchParams = {
  testId: string;
  sectionId: string;
  partNumber: 1 | 2 | 3;
  /** 1-based index within the engnovate question section/block. */
  questionNumberInSection: number;
  /** Global question number for display and client cache keys. */
  questionNumber?: number;
  nonce?: string;
};

export type ExplanationApiResponse = {
  success: true;
  data: ParsedExplanation;
  cached?: boolean;
};

export type ExplanationApiError = {
  success: false;
  error: string;
  retryable?: boolean;
};

export type UseQuestionExplanationState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "success"; data: ParsedExplanation; cached: boolean }
  | { status: "error"; message: string; retryable: boolean };

export type ExplanationDisplayVariant = "card" | "drawer";
