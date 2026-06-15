import type { ReadingPracticeTypeSlug } from "@/lib/reading-practice-catalog";
import {
  READING_PRACTICE_TYPES,
  isReadingPracticeTypeSlug,
} from "@/lib/reading-practice-catalog";
import type { IeltsHubCard } from "@/lib/ielts-hub-types";

export type ReadingQuestionGroupId =
  | "gap_filling"
  | "true_false"
  | "matching"
  | "multiple_choice"
  | "map_diagram"
  | "other";

export type ReadingQuestionGroup = {
  id: ReadingQuestionGroupId;
  label: string;
  /** Known subtypes; may include slugs with 0 sections until catalog grows. */
  subtypes: string[];
};

export const READING_QUESTION_GROUPS: ReadingQuestionGroup[] = [
  {
    id: "gap_filling",
    label: "Gap Filling",
    subtypes: [
      "summary_completion",
      "note_completion",
      "sentence_completion",
      "table_completion",
      "flow_chart_completion",
    ],
  },
  {
    id: "true_false",
    label: "True / False",
    subtypes: ["true_false_not_given", "yes_no_not_given"],
  },
  {
    id: "matching",
    label: "Matching",
    subtypes: [
      "matching_information",
      "matching_features",
      "matching_headings",
    ],
  },
  {
    id: "multiple_choice",
    label: "Multiple Choice",
    subtypes: ["one_choice", "two_choices", "choose_multiple"],
  },
  {
    id: "map_diagram",
    label: "Map / Diagram",
    subtypes: ["map_labeling", "diagram_labeling"],
  },
  {
    id: "other",
    label: "Other Types",
    subtypes: [],
  },
];

const SLUG_TO_LABEL = Object.fromEntries(
  READING_PRACTICE_TYPES.map((t) => [t.slug, t.label]),
) as Record<string, string>;

const LABEL_TO_SLUG = Object.fromEntries(
  READING_PRACTICE_TYPES.map((t) => [t.label, t.slug]),
) as Record<string, ReadingPracticeTypeSlug>;

const ASSIGNED_SLUGS = new Set(
  READING_QUESTION_GROUPS.filter((g) => g.id !== "other").flatMap(
    (g) => g.subtypes,
  ),
);

export function readingSlugToLabel(slug: string): string | undefined {
  return SLUG_TO_LABEL[slug];
}

export function readingLabelToSlug(label: string): ReadingPracticeTypeSlug | undefined {
  return LABEL_TO_SLUG[label];
}

export function readingGroupForSlug(slug: string): ReadingQuestionGroupId {
  for (const group of READING_QUESTION_GROUPS) {
    if (group.id === "other") continue;
    if (group.subtypes.includes(slug)) return group.id;
  }
  if (isReadingPracticeTypeSlug(slug)) return "other";
  return "other";
}

export function readingGroupSubtypes(
  groupId: ReadingQuestionGroupId,
): string[] {
  if (groupId === "other") {
    return READING_PRACTICE_TYPES.map((t) => t.slug).filter(
      (slug) => !ASSIGNED_SLUGS.has(slug),
    );
  }
  return (
    READING_QUESTION_GROUPS.find((g) => g.id === groupId)?.subtypes ?? []
  );
}

export function readingLabelsForSlugs(slugs: string[]): string[] {
  return slugs
    .map((s) => readingSlugToLabel(s))
    .filter((l): l is string => Boolean(l));
}

export function readingSlugsFromLabels(labels: string[]): string[] {
  return labels
    .map((l) => readingLabelToSlug(l))
    .filter((s): s is ReadingPracticeTypeSlug => Boolean(s));
}

export type ReadingSubtypeCount = {
  slug: string;
  label: string;
  count: number;
};

export type ReadingGroupCount = {
  id: ReadingQuestionGroupId;
  label: string;
  count: number;
  subtypes: ReadingSubtypeCount[];
};

export function readingQuestionGroupCounts(
  sectionCards: IeltsHubCard[],
): ReadingGroupCount[] {
  const labelCounts = new Map<string, number>();
  for (const card of sectionCards) {
    for (const label of card.questionTypes) {
      labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1);
    }
  }

  return READING_QUESTION_GROUPS.map((group) => {
    const slugs =
      group.id === "other"
        ? READING_PRACTICE_TYPES.map((t) => t.slug).filter(
            (slug) => !ASSIGNED_SLUGS.has(slug),
          )
        : group.subtypes;

    const subtypes: ReadingSubtypeCount[] = slugs.map((slug) => {
      const label = readingSlugToLabel(slug) ?? slug;
      return {
        slug,
        label,
        count: labelCounts.get(label) ?? 0,
      };
    });

    const count = subtypes.reduce((sum, s) => sum + s.count, 0);
    return { id: group.id, label: group.label, count, subtypes };
  });
}

export function parseReadingQtParam(qtParam: string | null): string[] {
  if (!qtParam?.trim()) return [];
  return qtParam
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((token) => {
      if (isReadingPracticeTypeSlug(token)) {
        return readingSlugToLabel(token) ?? token;
      }
      return token;
    })
    .filter(Boolean);
}

export function formatReadingQtParam(labels: string[]): string {
  const slugs = readingSlugsFromLabels(labels);
  return slugs.join(",");
}

export function groupAllSubtypesSelected(
  group: ReadingGroupCount,
  selectedLabels: string[],
): boolean {
  const withContent = group.subtypes.filter((s) => s.count > 0);
  if (withContent.length === 0) return false;
  return withContent.every((s) => selectedLabels.includes(s.label));
}

export function groupSomeSubtypesSelected(
  group: ReadingGroupCount,
  selectedLabels: string[],
): boolean {
  return group.subtypes.some(
    (s) => s.count > 0 && selectedLabels.includes(s.label),
  );
}
