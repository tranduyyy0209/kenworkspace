import { readingPracticeSectionKey } from "@/lib/ielts-practice-section-key";
export { readingPracticeSectionKey };
import { readingSets } from "@/lib/reading-data";
import { getReadingContent, hasTestContent, type ReadingQuestionBlock } from "@/lib/reading-content";
import {
  collectQuestionNumbersFromBlock,
  questionRangeFromBlock,
} from "@/lib/reading-intro-parse";

export const READING_PRACTICE_MIN_CAM = 10;
export const READING_PRACTICE_MAX_CAM = 21;

import {
  READING_PRACTICE_TYPES,
  isReadingPracticeTypeSlug,
  type ReadingPracticeTypeMeta,
  type ReadingPracticeTypeSlug,
} from "@/lib/reading-practice-types";
export { READING_PRACTICE_TYPES, isReadingPracticeTypeSlug };
export type { ReadingPracticeTypeMeta, ReadingPracticeTypeSlug };

export type ReadingPracticeSection = {
  setId: string;
  testId: string;
  part: 1 | 2 | 3;
  questionStart: number;
  questionEnd: number;
  examLabel: string;
  testLabel: string;
  type: ReadingPracticeTypeSlug;
};

export function readingPracticeSectionHref(section: ReadingPracticeSection): string {
  const q = new URLSearchParams({
    part: String(section.part),
    from: String(section.questionStart),
    to: String(section.questionEnd),
  });
  return `/reading/${section.setId}/${section.testId}?${q}`;
}

function practiceTypeForBlock(block: ReadingQuestionBlock): ReadingPracticeTypeSlug | null {
  switch (block.type) {
    case "summary":
    case "summaryFromList":
      return "summary_completion";
    case "trueFalseNg":
      return block.variant === "yesNoNg" ? "yes_no_not_given" : "true_false_not_given";
    case "paragraphMatch":
      return /heading/i.test(block.instruction)
        ? "matching_headings"
        : "matching_information";
    case "matchPerson":
      return "matching_features";
    case "notes":
      return /table/i.test(block.instruction) ? "table_completion" : "note_completion";
    case "tableCompletion":
      return "table_completion";
    case "sentenceCompletion":
      return "sentence_completion";
    case "multipleChoice":
      return "one_choice";
    case "chooseTwo":
      return "two_choices";
    default:
      return null;
  }
}

function buildCatalog(): Record<ReadingPracticeTypeSlug, ReadingPracticeSection[]> {
  const out = Object.fromEntries(
    READING_PRACTICE_TYPES.map((t) => [t.slug, [] as ReadingPracticeSection[]]),
  ) as Record<ReadingPracticeTypeSlug, ReadingPracticeSection[]>;
  const seen = new Set<string>();

  for (const set of readingSets) {
    if (
      !set.isNonCambridge &&
      (set.cambridgeNumber < READING_PRACTICE_MIN_CAM ||
        set.cambridgeNumber > READING_PRACTICE_MAX_CAM)
    ) {
      continue;
    }
    for (const test of set.tests) {
      if (!hasTestContent(set.id, test.id)) continue;
      const content = getReadingContent(set.id, test.id);
      if (!content) continue;
      for (const part of [1, 2, 3] as const) {
        for (const block of content.parts[part].blocks) {
          const type = practiceTypeForBlock(block);
          const range = questionRangeFromBlock(block);
          if (!type || !range) continue;
          const nums = collectQuestionNumbersFromBlock(block);
          if (nums.length === 0) continue;
          const dedupeKey = `${set.id}|${test.id}|${part}|q${range.start}-${range.end}|${type}`;
          if (seen.has(dedupeKey)) continue;
          seen.add(dedupeKey);
          out[type].push({
            setId: set.id,
            testId: test.id,
            part,
            questionStart: range.start,
            questionEnd: range.end,
            examLabel: set.examLabel,
            testLabel: test.label,
            type,
          });
        }
      }
    }
  }

  for (const slug of Object.keys(out) as ReadingPracticeTypeSlug[]) {
    out[slug].sort((a, b) => {
      const camDiff =
        Number.parseInt(a.examLabel.replace(/\D/g, ""), 10) -
        Number.parseInt(b.examLabel.replace(/\D/g, ""), 10);
      if (camDiff !== 0) return -camDiff;
      const testDiff = a.testLabel.localeCompare(b.testLabel, undefined, {
        numeric: true,
      });
      if (testDiff !== 0) return testDiff;
      if (a.part !== b.part) return a.part - b.part;
      return a.questionStart - b.questionStart;
    });
  }

  return out;
}

const catalog = buildCatalog();

export function getReadingPracticeSections(
  type: ReadingPracticeTypeSlug,
): ReadingPracticeSection[] {
  return catalog[type] ?? [];
}

export function getAllReadingPracticeSections(): ReadingPracticeSection[] {
  return READING_PRACTICE_TYPES.flatMap((t) => catalog[t.slug] ?? []);
}

export function getReadingPracticeTypeMeta(
  type: ReadingPracticeTypeSlug,
): ReadingPracticeTypeMeta | undefined {
  return READING_PRACTICE_TYPES.find((t) => t.slug === type);
}


export function formatReadingPracticeSectionLabel(
  section: ReadingPracticeSection,
): string {
  return `${section.examLabel} · ${section.testLabel} · Passage ${section.part} · Questions ${section.questionStart}–${section.questionEnd}`;
}
