import {
  readingPracticeByType,
  type ReadingPracticeSection,
  type ReadingPracticeType,
} from "./reading-practice-by-type-generated";
import { questionRangeFromBlock } from "./reading-intro-parse";
import type { ReadingQuestionBlock } from "./reading-content";

const PRACTICE_TYPE_LABELS: Record<ReadingPracticeType, string> = {
  one_choice: "One Choice",
  two_choices: "Choose Two",
  yes_no_not_given: "Yes / No / Not Given",
  true_false_not_given: "True / False / Not Given",
  matching_headings: "Matching Headings",
  matching_information: "Matching Information",
  matching_features: "Matching Features",
  sentence_completion: "Sentence Completion",
  note_completion: "Note Completion",
  table_completion: "Table Completion",
  summary_completion: "Summary Completion",
};

const ALL_PRACTICE_TYPES = Object.keys(
  PRACTICE_TYPE_LABELS,
) as ReadingPracticeType[];

function isReadingPracticeType(value: string): value is ReadingPracticeType {
  return ALL_PRACTICE_TYPES.includes(value as ReadingPracticeType);
}

export function getPracticeSectionsByType(
  type: string,
): ReadingPracticeSection[] {
  if (!isReadingPracticeType(type)) return [];
  return readingPracticeByType[type] ?? [];
}

type ReadingSectionPracticeParams = {
  part: 1 | 2 | 3;
  from: number;
  to: number;
};

export function readingSectionPracticeDraftScope(
  params: ReadingSectionPracticeParams,
): string {
  return `section-${params.part}-${params.from}-${params.to}`;
}

export function parseReadingSectionPracticeParams(
  searchParams: Pick<URLSearchParams, "get">,
): ReadingSectionPracticeParams | null {
  const part = Number(searchParams.get("part"));
  const from = Number(searchParams.get("from"));
  const to = Number(searchParams.get("to"));
  if (!Number.isFinite(part) || part < 1 || part > 3) return null;
  if (!Number.isFinite(from) || !Number.isFinite(to) || from < 1 || to < from) {
    return null;
  }
  return { part: part as 1 | 2 | 3, from, to };
}

export function blockOverlapsQuestionRange(
  block: ReadingQuestionBlock,
  from: number,
  to: number,
): boolean {
  const range = questionRangeFromBlock(block);
  if (!range) return false;
  return range.start <= to && range.end >= from;
}
