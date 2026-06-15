import type { ReadingQuestionBlock } from "@/lib/reading-content";
import type { ListeningPracticeTypeSlug } from "@/lib/listening-practice-sections";

const READING_BLOCK_LABELS: Record<string, string> = {
  true_false_not_given: "True - False - Not Given",
  yes_no_not_given: "Yes - No - Not Given",
  matching_headings: "Matching Headings",
  matching_information: "Matching Information",
  matching_features: "Matching Features",
  note_completion: "Gap Filling",
  table_completion: "Gap Filling",
  sentence_completion: "Gap Filling",
  summary_completion: "Gap Filling",
  one_choice: "Multiple Choice",
  two_choices: "Multiple Choice",
};

const LISTENING_TYPE_LABELS: Record<ListeningPracticeTypeSlug, string> = {
  note_completion: "Gap Filling",
  table_completion: "Gap Filling",
  one_choice: "Multiple Choice",
  two_choices: "Multiple Choice",
  matching: "Matching",
  map_labeling: "Plan / Map Labelling",
};

export function readingBlockDisplayLabel(block: ReadingQuestionBlock): string | null {
  switch (block.type) {
    case "summary":
    case "summaryFromList":
      return READING_BLOCK_LABELS.summary_completion;
    case "trueFalseNg":
      return block.variant === "yesNoNg"
        ? READING_BLOCK_LABELS.yes_no_not_given
        : READING_BLOCK_LABELS.true_false_not_given;
    case "paragraphMatch":
      return /heading/i.test(block.instruction)
        ? READING_BLOCK_LABELS.matching_headings
        : READING_BLOCK_LABELS.matching_information;
    case "matchPerson":
      return READING_BLOCK_LABELS.matching_features;
    case "notes":
      return READING_BLOCK_LABELS.note_completion;
    case "tableCompletion":
      return READING_BLOCK_LABELS.table_completion;
    case "sentenceCompletion":
      return READING_BLOCK_LABELS.sentence_completion;
    case "multipleChoice":
      return READING_BLOCK_LABELS.one_choice;
    case "chooseTwo":
      return READING_BLOCK_LABELS.two_choices;
    default:
      return null;
  }
}

export function listeningTypeDisplayLabel(
  type: ListeningPracticeTypeSlug,
): string {
  return LISTENING_TYPE_LABELS[type];
}

export function uniqueOrderedLabels(labels: Iterable<string>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const label of labels) {
    const trimmed = label.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export function formatCambridgeTestTag(
  cambridgeNumber: number,
  testNumber: number,
): string {
  return `[C${cambridgeNumber}T${testNumber}]`;
}
