// Pure filter/count helpers for the IELTS hub (no test data imports), so the
// hub client component can use them while cards are built on the server.
import type { IeltsHubCard, IeltsHubSkill, IeltsHubViewMode } from "@/lib/ielts-hub-types";
import {
  SPEAKING_PART1_TOPICS,
  SPEAKING_PART2_TYPES,
  SPEAKING_PART3_TOPICS,
  SPEAKING_PRACTICE_TOPICS,
  SpeakingPart1TopicId,
  SpeakingPart2TypeId,
  SpeakingPart3TopicId,
  SpeakingPracticeTopicId,
} from "@/lib/speaking-hub-metadata";
import {
  WRITING_TASK1_TYPES,
  WRITING_TASK2_TOPICS,
  WritingTask1TypeId,
  WritingTask2TopicId,
} from "@/lib/writing-hub-metadata";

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

export function ieltsHubQuestionTypeLabels(cards: IeltsHubCard[]): string[] {
  const labels = new Set<string>();
  for (const card of cards) {
    for (const label of card.questionTypes) {
      if (label.trim()) labels.add(label);
    }
  }
  return [...labels].sort((a, b) => a.localeCompare(b));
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
