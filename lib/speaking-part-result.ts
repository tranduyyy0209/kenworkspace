import type { SpeakingFeedbackResult } from "@/lib/ielts-speaking-feedback";

export type SpeakingPartQuestionResult = {
  questionId: string;
  questionText: string;
  answer: string;
  /** Feedback of the newest scored answer. */
  feedback: SpeakingFeedbackResult | null;
  /** The newest answer is saved but has no score yet. */
  unscored: boolean;
  /** The recording held no words that could be made out: to be said again. */
  unclear: boolean;
};

export type SpeakingPartResult = {
  questions: SpeakingPartQuestionResult[];
  /** Band of the part, from the questions that have a score. */
  band: number | null;
};
