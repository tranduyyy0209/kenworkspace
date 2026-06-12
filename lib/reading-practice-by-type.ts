import {
  readingPracticeByType,
  type ReadingPracticeSection,
  type ReadingPracticeType,
} from "./reading-practice-by-type-generated";
import { questionRangeFromBlock } from "./reading-intro-parse";
import type { ReadingQuestionBlock } from "./reading-content";

export type { ReadingPracticeSection, ReadingPracticeType };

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

export function isReadingPracticeType(value: string): value is ReadingPracticeType {
  return ALL_PRACTICE_TYPES.includes(value as ReadingPracticeType);
}

export function getPracticeTypeLabel(type: ReadingPracticeType): string {
  return PRACTICE_TYPE_LABELS[type];
}

export function getPracticeTypes(): Array<{
  type: ReadingPracticeType;
  label: string;
  count: number;
}> {
  return ALL_PRACTICE_TYPES.map((type) => ({
    type,
    label: getPracticeTypeLabel(type),
    count: readingPracticeByType[type]?.length ?? 0,
  }))
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export function getPracticeSectionsByType(
  type: string,
): ReadingPracticeSection[] {
  if (!isReadingPracticeType(type)) return [];
  return readingPracticeByType[type] ?? [];
}

export function formatPracticeSectionLabel(section: ReadingPracticeSection): string {
  const book = section.setId.match(/^cambridge-(\d+)$/)?.[1] ?? section.setId;
  const testNum = section.testId.match(/^test-(\d+)$/)?.[1] ?? section.testId;
  return `Cam ${book} Test ${testNum} · Passage ${section.passage} · Questions ${section.qStart}–${section.qEnd}`;
}

export function practiceSectionHref(section: ReadingPracticeSection): string {
  const params = new URLSearchParams({
    part: String(section.passage),
    from: String(section.qStart),
    to: String(section.qEnd),
  });
  return `/reading/${section.setId}/${section.testId}?${params.toString()}`;
}

export function comparePracticeSections(
  a: ReadingPracticeSection,
  b: ReadingPracticeSection,
): number {
  const bookA = Number(a.setId.match(/^cambridge-(\d+)$/)?.[1] ?? 0);
  const bookB = Number(b.setId.match(/^cambridge-(\d+)$/)?.[1] ?? 0);
  if (bookB !== bookA) return bookB - bookA;
  const testA = Number(a.testId.match(/^test-(\d+)$/)?.[1] ?? 0);
  const testB = Number(b.testId.match(/^test-(\d+)$/)?.[1] ?? 0);
  if (testA !== testB) return testA - testB;
  if (a.passage !== b.passage) return a.passage - b.passage;
  return a.qStart - b.qStart;
}

export type ReadingSectionPracticeParams = {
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
