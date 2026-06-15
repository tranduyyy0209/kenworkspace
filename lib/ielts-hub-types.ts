export type IeltsHubSkill = "reading" | "listening" | "writing" | "speaking";

export type IeltsHubViewMode = "passage" | "full" | "type";

export type IeltsHubCardKind = "passage" | "full" | "section";

export type IeltsHubCard = {
  id: string;
  kind: IeltsHubCardKind;
  skill: IeltsHubSkill;
  href: string;
  tag: string;
  title: string;
  subtitle?: string;
  part?: number;
  partLabel?: string;
  questionTypes: string[];
  questionStart?: number;
  questionEnd?: number;
  passageTitles?: string[];
  cambridgeNumber: number;
  examLabel: string;
  testLabel: string;
  searchText: string;
  coverUrl?: string;
  writingTask1Type?: string;
  writingTask2Topic?: string;
  writingTask1TypeLabel?: string;
  writingTask2TopicLabel?: string;
  speakingCuePreview?: string;
  speakingPartSummaries?: string[];
  speakingPart1TopicIds?: string[];
  speakingPart2TypeId?: string;
  speakingPart3TopicIds?: string[];
  speakingPracticeTopicIds?: string[];
  speakingGuideIdeaCount?: number;
};
