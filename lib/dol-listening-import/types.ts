export type DolListeningReviewRow = {
  answer: string[];
  evidence: string;
  audioClip?: [number, number];
  transcripts: Array<{
    startSec: number;
    endSec: number;
    text: string;
    speaker?: string;
  }>;
  keyword: string[];
  trap: string[];
  part: 1 | 2 | 3 | 4;
  questionType: string;
  dolTestId?: string;
  dolSectionId?: string;
};

export type DolListeningReviewMeta = Record<
  string,
  Record<number, DolListeningReviewRow>
>;

export type DolUserTestPayload = {
  id?: string;
  status?: string;
  test?: {
    id?: string;
    testID?: string;
    name?: string;
    skill?: string;
    audio?: { path?: string; name?: string };
  };
  testSections?: DolTestSection[];
};

export type DolTestSection = {
  id?: string;
  testSectionId?: string;
  name?: string;
  serialNumber?: number;
  testSeries?: number;
  questionGroups?: DolQuestionGroup[];
  subtitle?: Array<{
    type?: string;
    data?: { start?: number; end?: number; text?: string };
    character?: string | { name?: string };
  }>;
};

export type DolQuestionGroup = {
  id?: string;
  questions?: DolQuestion[];
};

export type DolQuestion = {
  uuid?: string;
  type?: string;
  question?: string;
  correctAnswers?: Array<{
    key?: number;
    value?: string;
    blankId?: string;
    explanation?: DolExplanation;
  }>;
  correctOptions?: Array<{
    key?: number;
    explanation?: DolExplanation;
  }>;
};

export type DolExplanation = {
  type?: string;
  detailExplanation?: string;
  startTimeInSeconds?: number;
  endTimeInSeconds?: number;
  transcripts?: Array<{
    startTimeInSeconds?: number;
    endTimeInSeconds?: number;
    text?: string;
    character?: { name?: string };
  }>;
  paraphrasing?: unknown;
};
