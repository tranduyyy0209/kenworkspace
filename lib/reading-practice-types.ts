// Light-weight Reading practice type metadata (no test data imports).

export type ReadingPracticeTypeSlug =
  | "summary_completion"
  | "true_false_not_given"
  | "yes_no_not_given"
  | "matching_information"
  | "matching_headings"
  | "matching_features"
  | "note_completion"
  | "table_completion"
  | "sentence_completion"
  | "one_choice"
  | "two_choices";

export type ReadingPracticeTypeMeta = {
  slug: ReadingPracticeTypeSlug;
  label: string;
};

export const READING_PRACTICE_TYPES: ReadingPracticeTypeMeta[] = [
  { slug: "summary_completion", label: "Summary Completion" },
  { slug: "true_false_not_given", label: "True / False / Not Given" },
  { slug: "matching_information", label: "Matching Information" },
  { slug: "note_completion", label: "Note Completion" },
  { slug: "matching_features", label: "Matching Features" },
  { slug: "one_choice", label: "One Choice" },
  { slug: "yes_no_not_given", label: "Yes / No / Not Given" },
  { slug: "sentence_completion", label: "Sentence Completion" },
  { slug: "two_choices", label: "Choose Two" },
  { slug: "matching_headings", label: "Matching Headings" },
  { slug: "table_completion", label: "Table Completion" },
];

export function isReadingPracticeTypeSlug(
  value: string,
): value is ReadingPracticeTypeSlug {
  return READING_PRACTICE_TYPES.some((t) => t.slug === value);
}
