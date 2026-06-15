import type { TranslationKey } from "@/lib/i18n";

const SLUG_I18N: Partial<Record<string, TranslationKey>> = {
  summary_completion: "readingBlockTypeSummaryCompletion",
  note_completion: "readingBlockTypeNoteCompletion",
  table_completion: "readingBlockTypeTableCompletion",
  sentence_completion: "readingBlockTypeSentenceCompletion",
  true_false_not_given: "readingBlockTypeTrueFalseNg",
  yes_no_not_given: "readingBlockTypeYesNoNg",
  matching_information: "readingBlockTypeMatchingInformation",
  matching_headings: "readingBlockTypeMatchingHeadings",
  matching_features: "readingBlockTypeMatchingFeatures",
  one_choice: "readingBlockTypeMultipleChoice",
  two_choices: "readingBlockTypeChooseTwo",
  map_labeling: "readingPracticeTypeMapLabeling",
  diagram_labeling: "readingPracticeTypeDiagramLabeling",
  flow_chart_completion: "readingPracticeTypeFlowChartCompletion",
  choose_multiple: "readingPracticeTypeChooseMultiple",
};

export function readingPracticeSlugI18nKey(
  slug: string,
): TranslationKey | null {
  return SLUG_I18N[slug] ?? null;
}

export function readingPracticeSlugDisplay(
  slug: string,
  t: (key: TranslationKey) => string,
  fallbackLabel?: string,
): string {
  const key = readingPracticeSlugI18nKey(slug);
  if (key) {
    return t(key);
  }
  return fallbackLabel ?? slug;
}
