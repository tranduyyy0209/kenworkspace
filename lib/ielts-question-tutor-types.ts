export type IeltsQuestionTutorSkill = "reading" | "listening";

export type IeltsQuestionTutorContextPayload = {
  skill: IeltsQuestionTutorSkill;
  setId: string;
  testId: string;
  questionNumber: number;
  part?: number;
  testLabel?: string;
  questionHint?: string;
  /** Block instructions, e.g. "Choose ONE WORD ONLY from the passage". */
  instruction?: string;
  userAnswer?: string;
  correctAnswer?: string;
  passageOrTranscript?: string;
  bundledEvidence?: string;
  options?: string;
};

export type IeltsQuestionTutorChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export type IeltsQuestionTutorChatMsg = IeltsQuestionTutorChatMessage & {
  id: string;
};

export function newIeltsQuestionTutorMsgId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}
