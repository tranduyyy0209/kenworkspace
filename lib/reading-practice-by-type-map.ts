import type { ReadingQuestionBlock } from "./reading-content";
import { questionRangeFromBlock } from "./reading-intro-parse";
import type {
  ReadingPracticeSection,
  ReadingPracticeType,
} from "./reading-practice-by-type-generated";

export function mapReadingBlockToPracticeType(
  block: ReadingQuestionBlock,
): ReadingPracticeType | null {
  switch (block.type) {
    case "multipleChoice":
      return "one_choice";
    case "chooseTwo":
      return "two_choices";
    case "trueFalseNg":
      return block.variant === "yesNoNg"
        ? "yes_no_not_given"
        : "true_false_not_given";
    case "paragraphMatch":
      if (block.headings && block.headings.length > 0) {
        return "matching_headings";
      }
      if (/heading/i.test(block.instruction)) {
        return "matching_headings";
      }
      return "matching_information";
    case "matchPerson":
      return "matching_features";
    case "sentenceCompletion":
      return "sentence_completion";
    case "notes":
      return "note_completion";
    case "tableCompletion":
      return "table_completion";
    case "summary":
    case "summaryFromList":
      return "summary_completion";
    default:
      return null;
  }
}

export function extractPracticeSectionFromBlock(
  block: ReadingQuestionBlock,
  setId: string,
  testId: string,
  passage: 1 | 2 | 3,
): (ReadingPracticeSection & { type: ReadingPracticeType }) | null {
  const type = mapReadingBlockToPracticeType(block);
  const range = questionRangeFromBlock(block);
  if (!type || !range) return null;
  return {
    type,
    setId,
    testId,
    passage,
    qStart: range.start,
    qEnd: range.end,
    blockType: block.type,
  };
}
