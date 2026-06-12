import type { ParsedExplanation } from "./ielts-explanation/types";

export type ListeningReviewExplanationProps = {
  showExplanation?: boolean;
  getPreloadedExplanation?: (qNum: number) => ParsedExplanation | null;
  getDetailedExplanation?: (qNum: number) => ParsedExplanation | null;
  onJumpToEvidence?: (quotes: string[], questionNumber?: number) => void;
  reviewedStoragePrefix?: string;
};
