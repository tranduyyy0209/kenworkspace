import { listeningSets } from "@/lib/listening-data";
import { getPartContent, hasTestContent } from "@/lib/listening-part-content";
import {
  collectListeningPartSections,
  type ListeningPracticeTypeSlug,
} from "@/lib/listening-practice-sections";

export const LISTENING_PRACTICE_MIN_CAM = 10;
export const LISTENING_PRACTICE_MAX_CAM = 20;

export type { ListeningPracticeTypeSlug };

export type ListeningPracticeTypeMeta = {
  slug: ListeningPracticeTypeSlug;
  label: string;
};

export const LISTENING_PRACTICE_TYPES: ListeningPracticeTypeMeta[] = [
  { slug: "note_completion", label: "Note / Form Completion" },
  { slug: "table_completion", label: "Table Completion" },
  { slug: "one_choice", label: "Multiple Choice" },
  { slug: "two_choices", label: "Choose Two" },
  { slug: "matching", label: "Matching" },
  { slug: "map_labeling", label: "Plan / Map Labelling" },
];

export type ListeningPracticeSection = {
  setId: string;
  testId: string;
  part: 1 | 2 | 3 | 4;
  questionStart: number;
  questionEnd: number;
  examLabel: string;
  testLabel: string;
  type: ListeningPracticeTypeSlug;
  blockKey: string;
};

export function listeningPracticeSectionKey(
  section: Pick<
    ListeningPracticeSection,
    "setId" | "testId" | "part" | "questionStart" | "questionEnd" | "blockKey"
  >,
): string {
  return `${section.setId}|${section.testId}|p${section.part}|q${section.questionStart}-${section.questionEnd}|${section.blockKey}`;
}

export function listeningPracticeSectionHref(
  section: ListeningPracticeSection,
): string {
  const q = new URLSearchParams({
    part: String(section.part),
    from: String(section.questionStart),
    to: String(section.questionEnd),
    block: section.blockKey,
  });
  return `/listening/${section.setId}/${section.testId}?${q}`;
}

function testHasListeningContent(setId: string, testId: string): boolean {
  return hasTestContent(setId, testId);
}

async function buildCatalog(): Promise<Record<ListeningPracticeTypeSlug, ListeningPracticeSection[]>> {
  return buildCatalogSync();
}

function buildCatalogSync(): Record<ListeningPracticeTypeSlug, ListeningPracticeSection[]> {
  const out = Object.fromEntries(
    LISTENING_PRACTICE_TYPES.map((t) => [t.slug, [] as ListeningPracticeSection[]]),
  ) as Record<ListeningPracticeTypeSlug, ListeningPracticeSection[]>;

  for (const set of listeningSets) {
    if (
      set.cambridgeNumber < LISTENING_PRACTICE_MIN_CAM ||
      set.cambridgeNumber > LISTENING_PRACTICE_MAX_CAM
    ) {
      continue;
    }
    for (const test of set.tests) {
      if (!testHasListeningContent(set.id, test.id)) continue;
      const content = getPartContent(set.id, test.id);
      for (const part of [1, 2, 3, 4] as const) {
        for (const block of collectListeningPartSections(content, part)) {
          out[block.type].push({
            setId: set.id,
            testId: test.id,
            part,
            questionStart: block.questionStart,
            questionEnd: block.questionEnd,
            examLabel: set.examLabel,
            testLabel: test.label,
            type: block.type,
            blockKey: block.blockKey,
          });
        }
      }
    }
  }

  for (const slug of Object.keys(out) as ListeningPracticeTypeSlug[]) {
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

const listeningPracticeCatalog = buildCatalogSync();

let catalogPromise: Promise<Record<ListeningPracticeTypeSlug, ListeningPracticeSection[]>> | null = null;

function ensureCatalog(): Promise<Record<ListeningPracticeTypeSlug, ListeningPracticeSection[]>> {
  if (!catalogPromise) catalogPromise = Promise.resolve(listeningPracticeCatalog);
  return catalogPromise;
}

export async function getListeningPracticeSectionsAsync(
  type: ListeningPracticeTypeSlug,
): Promise<ListeningPracticeSection[]> {
  const catalog = await ensureCatalog();
  return catalog[type] ?? [];
}

export function getListeningPracticeSections(
  type: ListeningPracticeTypeSlug,
): ListeningPracticeSection[] {
  return listeningPracticeCatalog[type] ?? [];
}

export function getAllListeningPracticeSections(): ListeningPracticeSection[] {
  return LISTENING_PRACTICE_TYPES.flatMap((t) => listeningPracticeCatalog[t.slug] ?? []);
}

export function getListeningPracticeTypeMeta(
  type: ListeningPracticeTypeSlug,
): ListeningPracticeTypeMeta | undefined {
  return LISTENING_PRACTICE_TYPES.find((t) => t.slug === type);
}

export function isListeningPracticeTypeSlug(
  value: string,
): value is ListeningPracticeTypeSlug {
  return LISTENING_PRACTICE_TYPES.some((t) => t.slug === value);
}

export function formatListeningPracticeSectionLabel(
  section: ListeningPracticeSection,
): string {
  return `${section.examLabel} · ${section.testLabel} · Part ${section.part} · Questions ${section.questionStart}–${section.questionEnd}`;
}
