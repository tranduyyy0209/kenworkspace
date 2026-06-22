export type LichessStudyListItem = {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
};

export type StudyCatalogItem = {
  id: string;
  name: string;
  author: string;
  description: string;
  tags: string[];
};

export type StudyCatalogSection = {
  id: string;
  title: string;
  studies: StudyCatalogItem[];
};

export type StudyCatalogResponse = {
  sections: StudyCatalogSection[];
};

export type FeaturedLichessStudy = {
  studyId: string;
  title: string;
  author: string;
  description: string;
  tags: string[];
  lichessUrl: string;
};

export type StudyChapterSummary = {
  id: string;
  name: string;
  studyName: string;
  studyId: string;
  fen: string;
  chapterMode?: string;
  chapterUrl: string;
  /** Ply count on the chapter mainline (0 = intro-only). */
  moveCount: number;
};

export type StudyChapterComment = {
  fen: string;
  text: string;
};

export type ParsedStudyChapter = {
  summary: StudyChapterSummary;
  initialFen: string;
  mainlineSans: string[];
  /** FEN after each ply: index 0 = start, 1 = after first move, … */
  fens: string[];
  commentsByFen: Map<string, string>;
  /** Variation lines stripped from mainline — shown as side reading. */
  variationSnippets: string[];
};
