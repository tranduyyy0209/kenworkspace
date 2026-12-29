import type { ReadingQuestionBlock } from "@/lib/reading-content";
import { collectQuestionNumbersFromBlock } from "@/lib/reading-intro-parse";

type ReadingBlockTypeKey =
  | "yesNoNg"
  | "trueFalseNg"
  | "multipleChoice"
  | "chooseTwo"
  | "summaryCompletion"
  | "noteCompletion"
  | "tableCompletion"
  | "sentenceCompletion"
  | "matchingInformation"
  | "matchingHeadings"
  | "matchingFeatures"
  | "matchingSentenceEndings";

function readingBlockTypeKey(
  block: ReadingQuestionBlock,
): ReadingBlockTypeKey | null {
  switch (block.type) {
    case "trueFalseNg":
      return block.variant === "yesNoNg" ? "yesNoNg" : "trueFalseNg";
    case "multipleChoice":
      return "multipleChoice";
    case "chooseTwo":
      return "chooseTwo";
    case "summary":
    case "summaryFromList":
      return "summaryCompletion";
    case "notes":
      return "noteCompletion";
    case "tableCompletion":
      return "tableCompletion";
    case "sentenceCompletion":
      return "sentenceCompletion";
    case "paragraphMatch":
      return /heading/i.test(block.instruction)
        ? "matchingHeadings"
        : "matchingInformation";
    case "matchPerson":
      return /ending/i.test(block.listLabel ?? "")
        ? "matchingSentenceEndings"
        : "matchingFeatures";
    default:
      return null;
  }
}

/** Short Cambridge-style label for sticky headers and question nav tooltips. */
export function readingBlockTypeI18nKey(
  block: ReadingQuestionBlock,
): string | null {
  const key = readingBlockTypeKey(block);
  if (!key) return null;
  return `readingBlockType${key.charAt(0).toUpperCase()}${key.slice(1)}`;
}

export function buildReadingQuestionTypeMap(
  blocks: ReadingQuestionBlock[],
  labelForBlock: (block: ReadingQuestionBlock) => string | null,
): Map<number, string> {
  const map = new Map<number, string>();
  for (const block of blocks) {
    const label = labelForBlock(block);
    if (!label) continue;
    for (const qNum of collectQuestionNumbersFromBlock(block)) {
      map.set(qNum, label);
    }
  }
  return map;
}
