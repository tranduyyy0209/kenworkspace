import { readingSets } from "@/lib/reading-data";
import { getReadingContent, hasTestContent } from "@/lib/reading-content";
import { READING_PART_COUNTS, READING_PART_STARTS } from "@/lib/reading-progress";
import { listeningSets } from "@/lib/listening-data";
import {
  getPartContent,
  hasTestContent as hasListeningTestContent,
  type PartContentMap,
} from "@/lib/listening-part-content";
import { collectListeningPartSections } from "@/lib/listening-practice-sections";
import { writingSets } from "@/lib/writing-data";
import { getWritingContent, hasWritingContent } from "@/lib/writing-content";
import {
  writingTask1TopicTitle,
  writingTask2TopicTitle,
} from "@/lib/writing-task-topic-title";
import { speakingCamSets } from "@/lib/speaking-cam-data";
import { hasSpeakingCamContent } from "@/lib/speaking-cam-content";
import type { IeltsHubCard, IeltsHubSkill, IeltsHubViewMode } from "@/lib/ielts-hub-types";
import {
  formatCambridgeTestTag,
  listeningTypeDisplayLabel,
  readingBlockDisplayLabel,
  uniqueOrderedLabels,
} from "@/lib/ielts-hub-question-labels";
import { ieltsHubCoverUrl } from "@/lib/ielts-hub-cover-images";
import { ieltsHubCoverFromPool } from "@/lib/ielts-hub-cover-pool";
import {
  LISTENING_PRACTICE_TYPES,
  getListeningPracticeSections,
  listeningPracticeSectionHref,
  listeningPracticeSectionKey,
} from "@/lib/listening-practice-catalog";
import {
  READING_PRACTICE_TYPES,
  getReadingPracticeSections,
  readingPracticeSectionHref,
  readingPracticeSectionKey,
} from "@/lib/reading-practice-catalog";
import {
  getWritingHubTestMeta,
  WRITING_TASK1_TYPES,
  WRITING_TASK2_TOPICS,
  type WritingTask1TypeId,
  type WritingTask2TopicId,
} from "@/lib/writing-hub-metadata";
import {
  getSpeakingHubTestMeta,
  SPEAKING_PART1_TOPICS,
  SPEAKING_PART2_TYPES,
  SPEAKING_PART3_TOPICS,
  SPEAKING_PRACTICE_TOPICS,
  type SpeakingPart1TopicId,
  type SpeakingPart2TypeId,
  type SpeakingPart3TopicId,
  type SpeakingPracticeTopicId,
} from "@/lib/speaking-hub-metadata";

const MIN_CAM = 10;
const MAX_CAM = 20;

const WRITING_PRACTICE_TYPES = [
  { label: "Task 1" },
  { label: "Task 2" },
] as const;

const SPEAKING_PRACTICE_TYPES = [
  { label: "Part 1" },
  { label: "Part 2" },
  { label: "Part 3" },
] as const;

const LISTENING_PART_RANGES: Record<1 | 2 | 3 | 4, { from: number; to: number }> =
  {
    1: { from: 1, to: 10 },
    2: { from: 11, to: 20 },
    3: { from: 21, to: 30 },
    4: { from: 31, to: 40 },
  };

function readingPassageHref(
  setId: string,
  testId: string,
  part: 1 | 2 | 3,
): string {
  const from = READING_PART_STARTS[part - 1];
  const count = READING_PART_COUNTS[part - 1];
  const to = from + count - 1;
  const q = new URLSearchParams({
    part: String(part),
    from: String(from),
    to: String(to),
  });
  return `/reading/${setId}/${testId}?${q}`;
}

function listeningPartHref(
  setId: string,
  testId: string,
  part: 1 | 2 | 3 | 4,
): string {
  const range = LISTENING_PART_RANGES[part];
  const q = new URLSearchParams({
    part: String(part),
    from: String(range.from),
    to: String(range.to),
    block: "practice",
  });
  return `/listening/${setId}/${testId}?${q}`;
}

function listeningPartTitle(content: PartContentMap, part: 1 | 2 | 3 | 4): string {
  const key = `part${part}` as keyof PartContentMap;
  const data = content[key];
  if (!data || typeof data !== "object") return `Part ${part}`;

  const obj = data as Record<string, unknown>;
  if (typeof obj.title === "string" && obj.title.trim()) return obj.title.trim();

  const matching = obj.matching as { title?: string } | undefined;
  if (matching?.title?.trim()) return matching.title.trim();

  const matchingRole = obj.matchingRole as { title?: string } | undefined;
  if (matchingRole?.title?.trim()) return matchingRole.title.trim();

  const table = obj.tableCompletion as { title?: string } | undefined;
  if (table?.title?.trim()) return table.title.trim();

  const notes = obj.notesCompletion as {
    sections?: { title?: string }[];
  } | undefined;
  const sectionTitle = notes?.sections?.find((s) => s.title?.trim())?.title;
  if (sectionTitle?.trim()) return sectionTitle.trim();

  return `Listening Part ${part}`;
}

function readingQuestionTypesForPart(
  setId: string,
  testId: string,
  part: 1 | 2 | 3,
): string[] {
  const content = getReadingContent(setId, testId);
  if (!content) return [];
  const labels: string[] = [];
  for (const block of content.parts[part].blocks) {
    const label = readingBlockDisplayLabel(block);
    if (label) labels.push(label);
  }
  return uniqueOrderedLabels(labels);
}

function listeningQuestionTypesForPart(
  content: PartContentMap,
  part: 1 | 2 | 3 | 4,
): string[] {
  const labels: string[] = [];
  for (const section of collectListeningPartSections(content, part)) {
    labels.push(listeningTypeDisplayLabel(section.type));
  }
  return uniqueOrderedLabels(labels);
}

function buildPassagePracticeTypeIndex(
  skill: "reading" | "listening",
): Map<string, string[]> {
  const map = new Map<string, string[]>();
  const types =
    skill === "reading" ? READING_PRACTICE_TYPES : LISTENING_PRACTICE_TYPES;
  for (const meta of types) {
    const sections =
      skill === "reading"
        ? getReadingPracticeSections(
            meta.slug as (typeof READING_PRACTICE_TYPES)[number]["slug"],
          )
        : getListeningPracticeSections(
            meta.slug as (typeof LISTENING_PRACTICE_TYPES)[number]["slug"],
          );
    for (const sec of sections) {
      const key = `${sec.setId}|${sec.testId}|${sec.part}`;
      const list = map.get(key) ?? [];
      if (!list.includes(meta.label)) list.push(meta.label);
      map.set(key, list);
    }
  }
  return map;
}

const readingPassagePracticeTypes = buildPassagePracticeTypeIndex("reading");
const listeningPassagePracticeTypes = buildPassagePracticeTypeIndex("listening");

function practiceTypesForPassage(
  skill: "reading" | "listening",
  setId: string,
  testId: string,
  part: number,
): string[] {
  const map =
    skill === "reading"
      ? readingPassagePracticeTypes
      : listeningPassagePracticeTypes;
  return map.get(`${setId}|${testId}|${part}`) ?? [];
}

function buildReadingCards(): IeltsHubCard[] {
  const cards: IeltsHubCard[] = [];

  for (const set of readingSets) {
    if (set.cambridgeNumber < MIN_CAM || set.cambridgeNumber > MAX_CAM) continue;

    for (const test of set.tests) {
      if (!hasTestContent(set.id, test.id)) continue;
      const content = getReadingContent(set.id, test.id);
      if (!content) continue;

      const tag = formatCambridgeTestTag(set.cambridgeNumber, test.testNumber);
      const passageTitles = content.passages.map((p) => p.title);
      const allTypes = uniqueOrderedLabels(
        content.passages.flatMap((p) =>
          practiceTypesForPassage("reading", set.id, test.id, p.part),
        ),
      );

      cards.push({
        id: `reading-full|${set.id}|${test.id}`,
        kind: "full",
        skill: "reading",
        href: `/reading/${set.id}/${test.id}`,
        tag,
        title: set.examLabel,
        subtitle: test.label,
        questionTypes: allTypes,
        passageTitles,
        cambridgeNumber: set.cambridgeNumber,
        examLabel: set.examLabel,
        testLabel: test.label,
        searchText: [
          tag,
          set.examLabel,
          test.label,
          ...passageTitles,
          ...allTypes,
        ]
          .join(" ")
          .toLowerCase(),
      });

      for (const passage of content.passages) {
        const part = passage.part as 1 | 2 | 3;
        const types = practiceTypesForPassage("reading", set.id, test.id, part);
        cards.push({
          id: `reading-passage|${set.id}|${test.id}|p${part}`,
          kind: "passage",
          skill: "reading",
          href: readingPassageHref(set.id, test.id, part),
          tag,
          title: passage.title,
          part,
          partLabel: `Passage ${part}`,
          questionTypes: types,
          cambridgeNumber: set.cambridgeNumber,
          examLabel: set.examLabel,
          testLabel: test.label,
          searchText: [
            tag,
            set.examLabel,
            test.label,
            passage.title,
            `passage ${part}`,
            ...types,
          ]
            .join(" ")
            .toLowerCase(),
        });
      }
    }
  }

  return cards.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "full" ? 1 : -1;
    if (a.cambridgeNumber !== b.cambridgeNumber) {
      return b.cambridgeNumber - a.cambridgeNumber;
    }
    const testCmp = a.testLabel.localeCompare(b.testLabel, undefined, {
      numeric: true,
    });
    if (testCmp !== 0) return testCmp;
    return (a.part ?? 0) - (b.part ?? 0);
  });
}

function buildListeningCards(): IeltsHubCard[] {
  const cards: IeltsHubCard[] = [];

  for (const set of listeningSets) {
    if (set.cambridgeNumber < MIN_CAM || set.cambridgeNumber > MAX_CAM) continue;

    for (const test of set.tests) {
      if (!hasListeningTestContent(set.id, test.id)) continue;
      const content = getPartContent(set.id, test.id);

      const tag = formatCambridgeTestTag(set.cambridgeNumber, test.testNumber);
      const passageTitles = ([1, 2, 3, 4] as const).map((part) =>
        listeningPartTitle(content, part),
      );
      const allTypes = uniqueOrderedLabels(
        ([1, 2, 3, 4] as const).flatMap((part) =>
          practiceTypesForPassage("listening", set.id, test.id, part),
        ),
      );

      cards.push({
        id: `listening-full|${set.id}|${test.id}`,
        kind: "full",
        skill: "listening",
        href: `/listening/${set.id}/${test.id}`,
        tag,
        title: set.examLabel,
        subtitle: test.label,
        questionTypes: allTypes,
        passageTitles,
        cambridgeNumber: set.cambridgeNumber,
        examLabel: set.examLabel,
        testLabel: test.label,
        searchText: [
          tag,
          set.examLabel,
          test.label,
          ...passageTitles,
          ...allTypes,
        ]
          .join(" ")
          .toLowerCase(),
      });

      for (const part of [1, 2, 3, 4] as const) {
        const title = listeningPartTitle(content, part);
        const types = practiceTypesForPassage("listening", set.id, test.id, part);
        cards.push({
          id: `listening-passage|${set.id}|${test.id}|p${part}`,
          kind: "passage",
          skill: "listening",
          href: listeningPartHref(set.id, test.id, part),
          tag,
          title,
          part,
          partLabel: `Part ${part}`,
          questionTypes: types,
          cambridgeNumber: set.cambridgeNumber,
          examLabel: set.examLabel,
          testLabel: test.label,
          searchText: [
            tag,
            set.examLabel,
            test.label,
            title,
            `part ${part}`,
            ...types,
          ]
            .join(" ")
            .toLowerCase(),
        });
      }
    }
  }

  return cards.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "full" ? 1 : -1;
    if (a.cambridgeNumber !== b.cambridgeNumber) {
      return b.cambridgeNumber - a.cambridgeNumber;
    }
    const testCmp = a.testLabel.localeCompare(b.testLabel, undefined, {
      numeric: true,
    });
    if (testCmp !== 0) return testCmp;
    return (a.part ?? 0) - (b.part ?? 0);
  });
}

function enrichWritingCard(
  card: Omit<
    IeltsHubCard,
    | "writingTask1Type"
    | "writingTask2Topic"
    | "writingTask1TypeLabel"
    | "writingTask2TopicLabel"
    | "searchText"
  > & { searchText: string },
  setId: string,
  testId: string,
): IeltsHubCard {
  const content = getWritingContent(setId, testId);
  const meta = getWritingHubTestMeta(setId, testId);
  const task1Image = content?.task1.imageUrl?.trim();
  const coverUrl =
    card.part === 1 && task1Image ? task1Image : card.coverUrl;

  if (!meta) {
    return coverUrl ? { ...card, coverUrl } : card;
  }

  const extra = [
    meta.task1TypeLabel,
    meta.task2TopicLabel,
    meta.task1Type,
    meta.task2Topic,
    content ? writingTask1TopicTitle(content.task1.prompt) : "",
    content ? writingTask2TopicTitle(content.task2.prompt) : "",
  ];
  return {
    ...card,
    coverUrl,
    writingTask1Type: meta.task1Type,
    writingTask2Topic: meta.task2Topic,
    writingTask1TypeLabel: meta.task1TypeLabel,
    writingTask2TopicLabel: meta.task2TopicLabel,
    searchText: [...extra, card.searchText].join(" ").toLowerCase(),
  };
}

function enrichSpeakingCard(
  card: Omit<
    IeltsHubCard,
    | "speakingCuePreview"
    | "speakingPartSummaries"
    | "speakingPart1TopicIds"
    | "speakingPart2TypeId"
    | "speakingPart3TopicIds"
    | "speakingPracticeTopicIds"
    | "speakingGuideIdeaCount"
    | "searchText"
  > & { searchText: string },
  setId: string,
  testId: string,
): IeltsHubCard {
  const meta = getSpeakingHubTestMeta(setId, testId);
  if (!meta) return card;
  const extra = [
    ...meta.part1TopicLabels,
    meta.part2TypeLabel,
    ...meta.part3TopicLabels,
    meta.cueHeadline,
    ...meta.practiceTopicIds,
  ];
  return {
    ...card,
    speakingCuePreview: meta.cuePreview,
    speakingPartSummaries: meta.partSummaries,
    speakingPart1TopicIds: meta.part1TopicIds,
    speakingPart2TypeId: meta.part2TypeId,
    speakingPart3TopicIds: meta.part3TopicIds,
    speakingPracticeTopicIds: meta.practiceTopicIds,
    speakingGuideIdeaCount: meta.guideIdeaCount,
    searchText: [...extra, card.searchText].join(" ").toLowerCase(),
  };
}

function buildWritingCards(): IeltsHubCard[] {
  const cards: IeltsHubCard[] = [];
  for (const set of writingSets) {
    if (set.cambridgeNumber < MIN_CAM || set.cambridgeNumber > MAX_CAM) continue;
    for (const test of set.tests) {
      if (!hasWritingContent(set.id, test.id)) continue;
      const tag = formatCambridgeTestTag(set.cambridgeNumber, test.testNumber);
      cards.push(
        enrichWritingCard(
          {
            id: `writing-full|${set.id}|${test.id}`,
            kind: "full",
            skill: "writing",
            href: `/ielts-writing/${set.id}/${test.id}`,
            tag,
            title: set.examLabel,
            subtitle: test.label,
            questionTypes: ["Task 1", "Task 2"],
            cambridgeNumber: set.cambridgeNumber,
            examLabel: set.examLabel,
            testLabel: test.label,
            searchText: [tag, set.examLabel, test.label, "writing task"]
              .join(" ")
              .toLowerCase(),
          },
          set.id,
          test.id,
        ),
      );
    }
  }
  return cards.sort(
    (a, b) =>
      b.cambridgeNumber - a.cambridgeNumber ||
      a.testLabel.localeCompare(b.testLabel, undefined, { numeric: true }),
  );
}

function buildSpeakingCards(): IeltsHubCard[] {
  const cards: IeltsHubCard[] = [];
  for (const set of speakingCamSets) {
    if (set.cambridgeNumber < MIN_CAM || set.cambridgeNumber > MAX_CAM) continue;
    for (const test of set.tests) {
      if (!hasSpeakingCamContent(set.id, test.id)) continue;
      const tag = formatCambridgeTestTag(set.cambridgeNumber, test.testNumber);
      cards.push(
        enrichSpeakingCard(
          {
            id: `speaking-full|${set.id}|${test.id}`,
            kind: "full",
            skill: "speaking",
            href: `/ielts-speaking/cam/${set.id}/${test.id}`,
            tag,
            title: set.examLabel,
            subtitle: test.label,
            questionTypes: ["Part 1", "Part 2", "Part 3"],
            cambridgeNumber: set.cambridgeNumber,
            examLabel: set.examLabel,
            testLabel: test.label,
            searchText: [tag, set.examLabel, test.label, "speaking cam"]
              .join(" ")
              .toLowerCase(),
          },
          set.id,
          test.id,
        ),
      );
    }
  }
  return cards.sort(
    (a, b) =>
      b.cambridgeNumber - a.cambridgeNumber ||
      a.testLabel.localeCompare(b.testLabel, undefined, { numeric: true }),
  );
}

function buildWritingSectionCards(): IeltsHubCard[] {
  const cards: IeltsHubCard[] = [];
  for (const set of writingSets) {
    if (set.cambridgeNumber < MIN_CAM || set.cambridgeNumber > MAX_CAM) continue;
    for (const test of set.tests) {
      if (!hasWritingContent(set.id, test.id)) continue;
      const tag = formatCambridgeTestTag(set.cambridgeNumber, test.testNumber);
      const content = getWritingContent(set.id, test.id);
      for (const task of [1, 2] as const) {
        const label = task === 1 ? "Task 1" : "Task 2";
        const meta = getWritingHubTestMeta(set.id, test.id);
        const topicTitle =
          task === 1 && content
            ? writingTask1TopicTitle(content.task1.prompt)
            : task === 2 && content
              ? writingTask2TopicTitle(content.task2.prompt)
              : task === 1
                ? (meta?.task1TypeLabel ?? label)
                : (meta?.task2TopicLabel ?? label);
        cards.push(
          enrichWritingCard(
            {
              id: `writing-section|${set.id}|${test.id}|task${task}`,
              kind: "section",
              skill: "writing",
              href: `/ielts-writing/${set.id}/${test.id}?task=${task}`,
              tag,
              title: topicTitle,
              subtitle: test.label,
              part: task,
              partLabel: label,
              questionTypes: [label],
              cambridgeNumber: set.cambridgeNumber,
              examLabel: set.examLabel,
              testLabel: test.label,
              searchText: [tag, set.examLabel, test.label, label, "writing"]
                .join(" ")
                .toLowerCase(),
            },
            set.id,
            test.id,
          ),
        );
      }
    }
  }
  return cards.sort(
    (a, b) =>
      b.cambridgeNumber - a.cambridgeNumber ||
      a.testLabel.localeCompare(b.testLabel, undefined, { numeric: true }) ||
      (a.part ?? 0) - (b.part ?? 0),
  );
}

function buildSpeakingSectionCards(): IeltsHubCard[] {
  const cards: IeltsHubCard[] = [];
  for (const set of speakingCamSets) {
    if (set.cambridgeNumber < MIN_CAM || set.cambridgeNumber > MAX_CAM) continue;
    for (const test of set.tests) {
      if (!hasSpeakingCamContent(set.id, test.id)) continue;
      const tag = formatCambridgeTestTag(set.cambridgeNumber, test.testNumber);
      const meta = getSpeakingHubTestMeta(set.id, test.id);
      for (const part of [1, 2, 3] as const) {
        const label = `Part ${part}`;
        const title =
          part === 1
            ? (meta?.part1TopicLabels.slice(0, 3).join(" · ") ?? label)
            : part === 2
              ? (meta?.cuePreview || meta?.cueHeadline || label)
              : (meta?.part3TopicLabels.slice(0, 3).join(" · ") ?? label);
        cards.push(
          enrichSpeakingCard(
            {
              id: `speaking-section|${set.id}|${test.id}|p${part}`,
              kind: "section",
              skill: "speaking",
              href: `/ielts-speaking/cam/${set.id}/${test.id}?part=${part}`,
              tag,
              title,
              subtitle: test.label,
              part,
              partLabel: label,
              questionTypes: [label],
              cambridgeNumber: set.cambridgeNumber,
              examLabel: set.examLabel,
              testLabel: test.label,
              searchText: [tag, set.examLabel, test.label, label, title, "speaking"]
                .join(" ")
                .toLowerCase(),
            },
            set.id,
            test.id,
          ),
        );
      }
    }
  }
  return cards.sort(
    (a, b) =>
      b.cambridgeNumber - a.cambridgeNumber ||
      a.testLabel.localeCompare(b.testLabel, undefined, { numeric: true }) ||
      (a.part ?? 0) - (b.part ?? 0),
  );
}

function cambridgeNumberFromSetId(setId: string): number {
  return Number(setId.match(/^cambridge-(\d+)$/)?.[1] ?? 0);
}

function testNumberFromTestId(testId: string): number {
  return Number(testId.match(/^test-(\d+)$/)?.[1] ?? 0);
}

function buildListeningSectionCards(): IeltsHubCard[] {
  const cards: IeltsHubCard[] = [];
  for (const meta of LISTENING_PRACTICE_TYPES) {
    for (const section of getListeningPracticeSections(meta.slug)) {
      const cam = cambridgeNumberFromSetId(section.setId);
      const tag = formatCambridgeTestTag(cam, testNumberFromTestId(section.testId));
      const key = listeningPracticeSectionKey(section);
      cards.push({
        id: `listening-section|${key}`,
        kind: "section",
        skill: "listening",
        href: listeningPracticeSectionHref(section),
        tag,
        title: `Questions ${section.questionStart}–${section.questionEnd}`,
        subtitle: section.testLabel,
        part: section.part,
        partLabel: `Part ${section.part}`,
        questionTypes: [meta.label],
        questionStart: section.questionStart,
        questionEnd: section.questionEnd,
        cambridgeNumber: cam,
        examLabel: section.examLabel,
        testLabel: section.testLabel,
        searchText: [
          tag,
          section.examLabel,
          section.testLabel,
          meta.label,
          `part ${section.part}`,
          `questions ${section.questionStart}`,
          String(section.questionEnd),
        ]
          .join(" ")
          .toLowerCase(),
      });
    }
  }
  return cards.sort(
    (a, b) =>
      b.cambridgeNumber - a.cambridgeNumber ||
      a.testLabel.localeCompare(b.testLabel, undefined, { numeric: true }) ||
      (a.part ?? 0) - (b.part ?? 0) ||
      a.title.localeCompare(b.title, undefined, { numeric: true }),
  );
}

function buildReadingSectionCards(): IeltsHubCard[] {
  const cards: IeltsHubCard[] = [];
  const seenIds = new Set<string>();
  for (const meta of READING_PRACTICE_TYPES) {
    for (const section of getReadingPracticeSections(meta.slug)) {
      const cam = cambridgeNumberFromSetId(section.setId);
      const tag = formatCambridgeTestTag(cam, testNumberFromTestId(section.testId));
      const key = readingPracticeSectionKey(section);
      const id = `reading-section|${key}`;
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      cards.push({
        id,
        kind: "section",
        skill: "reading",
        href: readingPracticeSectionHref(section),
        tag,
        title: `Questions ${section.questionStart}–${section.questionEnd}`,
        subtitle: section.testLabel,
        part: section.part,
        partLabel: `Passage ${section.part}`,
        questionTypes: [meta.label],
        questionStart: section.questionStart,
        questionEnd: section.questionEnd,
        cambridgeNumber: cam,
        examLabel: section.examLabel,
        testLabel: section.testLabel,
        searchText: [
          tag,
          section.examLabel,
          section.testLabel,
          meta.label,
          `passage ${section.part}`,
          `questions ${section.questionStart}`,
          String(section.questionEnd),
        ]
          .join(" ")
          .toLowerCase(),
      });
    }
  }
  return cards.sort(
    (a, b) =>
      b.cambridgeNumber - a.cambridgeNumber ||
      a.testLabel.localeCompare(b.testLabel, undefined, { numeric: true }) ||
      (a.part ?? 0) - (b.part ?? 0) ||
      a.title.localeCompare(b.title, undefined, { numeric: true }),
  );
}

const catalogs: Record<IeltsHubSkill, IeltsHubCard[]> = {
  reading: buildReadingCards(),
  listening: buildListeningCards(),
  writing: buildWritingCards(),
  speaking: buildSpeakingCards(),
};

const sectionCatalogs: Partial<Record<IeltsHubSkill, IeltsHubCard[]>> = {
  reading: buildReadingSectionCards(),
  listening: buildListeningSectionCards(),
  writing: buildWritingSectionCards(),
  speaking: buildSpeakingSectionCards(),
};

export function getIeltsHubPracticeSectionCards(
  skill: IeltsHubSkill,
): IeltsHubCard[] {
  return (sectionCatalogs[skill] ?? []).map((card) => {
    const coverUrl = resolveIeltsHubCoverUrl(card);
    return coverUrl ? { ...card, coverUrl } : card;
  });
}

export function ieltsHubPracticeTypeOptions(
  skill: IeltsHubSkill,
): Array<{ label: string; count: number }> {
  const cards = getIeltsHubPracticeSectionCards(skill);
  const counts = new Map<string, number>();
  for (const card of cards) {
    for (const label of card.questionTypes) {
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
  }
  const types =
    skill === "listening"
      ? LISTENING_PRACTICE_TYPES
      : skill === "reading"
        ? READING_PRACTICE_TYPES
        : skill === "writing"
          ? WRITING_PRACTICE_TYPES
          : skill === "speaking"
            ? SPEAKING_PRACTICE_TYPES
            : [];
  return types.map((t) => ({ label: t.label, count: counts.get(t.label) ?? 0 }));
}

export function getIeltsHubCards(skill: IeltsHubSkill): IeltsHubCard[] {
  return (catalogs[skill] ?? []).map((card) => {
    const coverUrl = resolveIeltsHubCoverUrl(card);
    return coverUrl ? { ...card, coverUrl } : card;
  });
}

function sectionCoverAvoidUrls(card: IeltsHubCard): string[] {
  const avoid: string[] = [];
  if (card.skill === "reading" || card.skill === "listening") {
    const m = card.id.match(
      /^(?:reading|listening)-section\|(cambridge-\d+)\|(test-\d+)\|p(\d+)/,
    );
    if (m) {
      const [, setId, testId, part] = m;
      const passageCover = ieltsHubCoverUrl(
        `${card.skill}-passage|${setId}|${testId}|p${part}`,
      );
      if (passageCover) avoid.push(passageCover);
    }
  }
  if (card.skill === "writing") {
    const m = card.id.match(/^writing-section\|(cambridge-\d+)\|(test-\d+)/);
    if (m) {
      const [, setId, testId] = m;
      const fullCover = ieltsHubCoverUrl(`writing-full|${setId}|${testId}`);
      if (fullCover) avoid.push(fullCover);
    }
  }
  if (card.skill === "speaking") {
    const m = card.id.match(/^speaking-section\|(cambridge-\d+)\|(test-\d+)/);
    if (m) {
      const [, setId, testId] = m;
      const fullCover = ieltsHubCoverUrl(`speaking-full|${setId}|${testId}`);
      if (fullCover) avoid.push(fullCover);
    }
  }
  return avoid;
}

function resolveIeltsHubCoverUrl(card: IeltsHubCard): string | undefined {
  if (card.kind === "section") {
    const direct = ieltsHubCoverUrl(card.id);
    if (direct) return direct;
    return ieltsHubCoverFromPool(card.id, sectionCoverAvoidUrls(card));
  }
  if (card.kind === "full" && (card.skill === "reading" || card.skill === "listening")) {
    const parts = card.id.split("|");
    const setId = parts[1];
    const testId = parts[2];
    if (setId && testId) {
      const passageCover = ieltsHubCoverUrl(
        `${card.skill}-passage|${setId}|${testId}|p1`,
      );
      if (passageCover) return passageCover;
    }
  }
  return ieltsHubCoverUrl(card.id);
}

export function ieltsHubQuestionTypeLabels(cards: IeltsHubCard[]): string[] {
  const labels = new Set<string>();
  for (const card of cards) {
    for (const label of card.questionTypes) {
      if (label.trim()) labels.add(label);
    }
  }
  return [...labels].sort((a, b) => a.localeCompare(b));
}

export function filterIeltsHubCards(
  cards: IeltsHubCard[],
  opts: {
    viewMode: IeltsHubViewMode;
    partFilter: number;
    query: string;
    questionTypes?: string[];
  },
): IeltsHubCard[] {
  const q = opts.query.trim().toLowerCase();
  const typeFilter = opts.questionTypes ?? [];
  return cards.filter((card) => {
    if (opts.viewMode === "type") {
      if (card.kind !== "section") return false;
    } else if (card.kind !== opts.viewMode) {
      return false;
    }
    if (
      opts.viewMode === "passage" &&
      opts.partFilter > 0 &&
      card.part !== opts.partFilter
    ) {
      return false;
    }
    if (
      typeFilter.length > 0 &&
      !typeFilter.some((t) => card.questionTypes.includes(t))
    ) {
      return false;
    }
    if (q && !card.searchText.includes(q)) return false;
    return true;
  });
}

export function writingTask1TypeCounts(
  cards: IeltsHubCard[],
): Array<{ id: WritingTask1TypeId; label: string; count: number }> {
  const counts = new Map<WritingTask1TypeId, number>();
  for (const card of cards) {
    if (!card.writingTask1Type) continue;
    if (card.kind === "section" && card.part !== 1) continue;
    const id = card.writingTask1Type as WritingTask1TypeId;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return WRITING_TASK1_TYPES.map((t) => ({
    id: t.id,
    label: t.label,
    count: counts.get(t.id) ?? 0,
  }));
}

export function writingTask2TopicCounts(
  cards: IeltsHubCard[],
): Array<{ id: WritingTask2TopicId; label: string; count: number }> {
  const counts = new Map<WritingTask2TopicId, number>();
  for (const card of cards) {
    if (!card.writingTask2Topic) continue;
    if (card.kind === "section" && card.part !== 2) continue;
    const id = card.writingTask2Topic as WritingTask2TopicId;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return WRITING_TASK2_TOPICS.map((t) => ({
    id: t.id,
    label: t.label,
    count: counts.get(t.id) ?? 0,
  }));
}

export function filterWritingHubCards(
  cards: IeltsHubCard[],
  opts: {
    query: string;
    taskFilter: 0 | 1 | 2;
    task1Types: WritingTask1TypeId[];
    task2Topics: WritingTask2TopicId[];
    useSections: boolean;
  },
): IeltsHubCard[] {
  const q = opts.query.trim().toLowerCase();
  const wantsTask1 =
    opts.taskFilter === 1 || opts.task1Types.length > 0;
  const wantsTask2 =
    opts.taskFilter === 2 || opts.task2Topics.length > 0;

  return cards.filter((card) => {
    if (opts.useSections) {
      if (card.kind !== "section") return false;
    } else if (card.kind !== "full") {
      return false;
    }

    if (opts.useSections && card.part === 1) {
      if (opts.taskFilter === 2) return false;
      if (wantsTask2 && !wantsTask1) return false;
      if (
        opts.task1Types.length > 0 &&
        (!card.writingTask1Type ||
          !opts.task1Types.includes(card.writingTask1Type as WritingTask1TypeId))
      ) {
        return false;
      }
    }

    if (opts.useSections && card.part === 2) {
      if (opts.taskFilter === 1) return false;
      if (wantsTask1 && !wantsTask2) return false;
      if (
        opts.task2Topics.length > 0 &&
        (!card.writingTask2Topic ||
          !opts.task2Topics.includes(card.writingTask2Topic as WritingTask2TopicId))
      ) {
        return false;
      }
    }

    if (!opts.useSections) {
      const t1Ok =
        opts.task1Types.length === 0 ||
        (card.writingTask1Type &&
          opts.task1Types.includes(card.writingTask1Type as WritingTask1TypeId));
      const t2Ok =
        opts.task2Topics.length === 0 ||
        (card.writingTask2Topic &&
          opts.task2Topics.includes(card.writingTask2Topic as WritingTask2TopicId));
      if (opts.task1Types.length > 0 && opts.task2Topics.length > 0) {
        if (!t1Ok && !t2Ok) return false;
      } else if (opts.task1Types.length > 0 && !t1Ok) {
        return false;
      } else if (opts.task2Topics.length > 0 && !t2Ok) {
        return false;
      }
    }

    if (q && !card.searchText.includes(q)) return false;
    return true;
  });
}

export function speakingPracticeTopicCounts(
  cards: IeltsHubCard[],
): Array<{ id: SpeakingPracticeTopicId; label: string; count: number }> {
  const counts = new Map<SpeakingPracticeTopicId, number>();
  for (const card of cards) {
    if (card.kind !== "section" && card.kind !== "full") continue;
    for (const id of card.speakingPracticeTopicIds ?? []) {
      counts.set(
        id as SpeakingPracticeTopicId,
        (counts.get(id as SpeakingPracticeTopicId) ?? 0) + 1,
      );
    }
  }
  return SPEAKING_PRACTICE_TOPICS.map((t) => ({
    id: t.id,
    label: t.label,
    count: counts.get(t.id) ?? 0,
  }));
}

export function speakingPart1TopicCounts(
  sectionCards: IeltsHubCard[],
): Array<{ id: SpeakingPart1TopicId; label: string; count: number }> {
  const counts = new Map<SpeakingPart1TopicId, number>();
  for (const card of sectionCards) {
    if (card.part !== 1) continue;
    for (const id of card.speakingPart1TopicIds ?? []) {
      counts.set(
        id as SpeakingPart1TopicId,
        (counts.get(id as SpeakingPart1TopicId) ?? 0) + 1,
      );
    }
  }
  return SPEAKING_PART1_TOPICS.map((t) => ({
    id: t.id,
    label: t.label,
    count: counts.get(t.id) ?? 0,
  }));
}

export function speakingPart2TypeCounts(
  sectionCards: IeltsHubCard[],
): Array<{ id: SpeakingPart2TypeId; label: string; count: number }> {
  const counts = new Map<SpeakingPart2TypeId, number>();
  for (const card of sectionCards) {
    if (card.part !== 2 || !card.speakingPart2TypeId) continue;
    const id = card.speakingPart2TypeId as SpeakingPart2TypeId;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return SPEAKING_PART2_TYPES.map((t) => ({
    id: t.id,
    label: t.label,
    count: counts.get(t.id) ?? 0,
  }));
}

export function speakingPart3TopicCounts(
  sectionCards: IeltsHubCard[],
): Array<{ id: SpeakingPart3TopicId; label: string; count: number }> {
  const counts = new Map<SpeakingPart3TopicId, number>();
  for (const card of sectionCards) {
    if (card.part !== 3) continue;
    for (const id of card.speakingPart3TopicIds ?? []) {
      counts.set(
        id as SpeakingPart3TopicId,
        (counts.get(id as SpeakingPart3TopicId) ?? 0) + 1,
      );
    }
  }
  return SPEAKING_PART3_TOPICS.map((t) => ({
    id: t.id,
    label: t.label,
    count: counts.get(t.id) ?? 0,
  }));
}

export function filterSpeakingHubCards(
  cards: IeltsHubCard[],
  opts: {
    query: string;
    partFilter: 0 | 1 | 2 | 3;
    part1Topics: SpeakingPart1TopicId[];
    part2Types: SpeakingPart2TypeId[];
    part3Topics: SpeakingPart3TopicId[];
    useSections: boolean;
  },
): IeltsHubCard[] {
  const q = opts.query.trim().toLowerCase();
  const wantsPart1 =
    opts.partFilter === 1 || opts.part1Topics.length > 0;
  const wantsPart2 =
    opts.partFilter === 2 || opts.part2Types.length > 0;
  const wantsPart3 =
    opts.partFilter === 3 || opts.part3Topics.length > 0;

  return cards.filter((card) => {
    if (opts.useSections) {
      if (card.kind !== "section") return false;
    } else if (card.kind !== "full") {
      return false;
    }

    if (opts.partFilter > 0 && card.part !== opts.partFilter) return false;

    if (opts.useSections && card.part === 1) {
      if (opts.partFilter === 2 || opts.partFilter === 3) return false;
      if ((wantsPart2 || wantsPart3) && !wantsPart1) {
        return false;
      }
      if (
        opts.part1Topics.length > 0 &&
        !(card.speakingPart1TopicIds ?? []).some((id) =>
          opts.part1Topics.includes(id as SpeakingPart1TopicId),
        )
      ) {
        return false;
      }
    }

    if (opts.useSections && card.part === 2) {
      if (opts.partFilter === 1 || opts.partFilter === 3) return false;
      if ((wantsPart1 || wantsPart3) && !wantsPart2) {
        return false;
      }
      if (
        opts.part2Types.length > 0 &&
        (!card.speakingPart2TypeId ||
          !opts.part2Types.includes(
            card.speakingPart2TypeId as SpeakingPart2TypeId,
          ))
      ) {
        return false;
      }
    }

    if (opts.useSections && card.part === 3) {
      if (opts.partFilter === 1 || opts.partFilter === 2) return false;
      if ((wantsPart1 || wantsPart2) && !wantsPart3) {
        return false;
      }
      if (
        opts.part3Topics.length > 0 &&
        !(card.speakingPart3TopicIds ?? []).some((id) =>
          opts.part3Topics.includes(id as SpeakingPart3TopicId),
        )
      ) {
        return false;
      }
    }

    if (!opts.useSections && opts.partFilter === 0) {
      const p1Ok =
        opts.part1Topics.length === 0 ||
        (card.speakingPart1TopicIds ?? []).some((id) =>
          opts.part1Topics.includes(id as SpeakingPart1TopicId),
        );
      const p2Ok =
        opts.part2Types.length === 0 ||
        (card.speakingPart2TypeId &&
          opts.part2Types.includes(card.speakingPart2TypeId as SpeakingPart2TypeId));
      const p3Ok =
        opts.part3Topics.length === 0 ||
        (card.speakingPart3TopicIds ?? []).some((id) =>
          opts.part3Topics.includes(id as SpeakingPart3TopicId),
        );

      const filters = [
        opts.part1Topics.length > 0,
        opts.part2Types.length > 0,
        opts.part3Topics.length > 0,
      ].filter(Boolean).length;

      if (filters > 0) {
        const match =
          (opts.part1Topics.length > 0 && p1Ok) ||
          (opts.part2Types.length > 0 && p2Ok) ||
          (opts.part3Topics.length > 0 && p3Ok);
        if (!match) return false;
      }
    }

    if (q && !card.searchText.includes(q)) return false;
    return true;
  });
}

export function ieltsHubPassageCounts(
  cards: IeltsHubCard[],
  skill: IeltsHubSkill,
): Record<number, number> {
  const maxPart = skill === "listening" ? 4 : skill === "reading" ? 3 : 0;
  const counts: Record<number, number> = {};
  for (let p = 1; p <= maxPart; p++) counts[p] = 0;
  for (const card of cards) {
    if (card.kind !== "passage" || !card.part) continue;
    counts[card.part] = (counts[card.part] ?? 0) + 1;
  }
  return counts;
}

export function isIeltsHubSkill(value: string): value is IeltsHubSkill {
  return (
    value === "reading" ||
    value === "listening" ||
    value === "writing" ||
    value === "speaking"
  );
}
