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
  cards: IeltsHubCard[],
): ReadingGroupCount[] {
  const labelCounts = new Map<string, number>();
  for (const card of cards) {
    if (card.kind !== "passage" && card.kind !== "section") continue;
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

    const groupLabels = new Set(readingLabelsForSlugs(slugs));

    const subtypes: ReadingSubtypeCount[] = slugs.map((slug) => {
      const label = readingSlugToLabel(slug) ?? slug;
      return {
        slug,
        label,
        count: labelCounts.get(label) ?? 0,
      };
    });

    const count = cards.filter(
      (card) =>
        (card.kind === "passage" || card.kind === "section") &&
        card.questionTypes.some((label) => groupLabels.has(label)),
    ).length;

    return { id: group.id, label: group.label, count, subtypes };
  });
}

export function readingLabelsForGroup(
  groupId: ReadingQuestionGroupId,
): string[] {
  return readingLabelsForSlugs(readingGroupSubtypes(groupId));
}

export function isReadingQuestionGroupId(
  token: string,
): token is ReadingQuestionGroupId {
  return READING_QUESTION_GROUPS.some((g) => g.id === token);
}

export function labelsWithContentInGroup(
  group: ReadingGroupCount,
): string[] {
  return group.subtypes.filter((s) => s.count > 0).map((s) => s.label);
}

export function parseReadingQtParam(qtParam: string | null): string[] {
  if (!qtParam?.trim()) return [];
  const labels = new Set<string>();
  for (const token of qtParam.split(",").map((s) => s.trim()).filter(Boolean)) {
    if (isReadingQuestionGroupId(token)) {
      for (const label of readingLabelsForGroup(token)) {
        labels.add(label);
      }
      continue;
    }
    if (isReadingPracticeTypeSlug(token)) {
      const label = readingSlugToLabel(token);
      if (label) labels.add(label);
      continue;
    }
    labels.add(token);
  }
  return [...labels];
}

export function formatReadingQtParam(labels: string[]): string {
  const selected = new Set(labels);
  const tokens: string[] = [];
  const consumed = new Set<string>();

  for (const group of READING_QUESTION_GROUPS) {
    if (group.id === "other") continue;
    const groupLabels = readingLabelsForGroup(group.id);
    if (groupLabels.length === 0) continue;
    if (groupLabels.every((l) => selected.has(l))) {
      tokens.push(group.id);
      groupLabels.forEach((l) => consumed.add(l));
    }
  }

  for (const label of selected) {
    if (consumed.has(label)) continue;
    const slug = readingLabelToSlug(label);
    tokens.push(slug ?? label);
  }
  return tokens.join(",");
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
