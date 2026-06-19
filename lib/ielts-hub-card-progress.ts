"use client";

import type { IeltsHubCard } from "@/lib/ielts-hub-types";
import {
  countCompletedParts,
  getIeltsExamHubStatus,
  type IeltsExamHubStatus,
} from "@/lib/ielts-exam-progress-shared";
import {
  countWritingCompletedTasks,
  getWritingHubStatus,
  WRITING_TASK_COUNT,
  type WritingProgressEntry,
} from "@/lib/writing-progress";
import { LISTENING_PART_COUNT, type ListeningProgressEntry } from "@/lib/listening-progress";
import {
  READING_PART_COUNT,
  READING_PART_COUNTS,
  READING_PART_STARTS,
  type ReadingProgressEntry,
} from "@/lib/reading-progress";

export type IeltsHubCardProgress = {
  status: IeltsExamHubStatus;
  primary: string;
  secondary?: string;
};

function testKeyFromCard(card: IeltsHubCard): {
  setId: string;
  testId: string;
} | null {
  const parts = card.id.split("|");
  if (parts.length < 3) return null;
  const setId = parts[1];
  const testId = parts[2];
  if (!setId?.startsWith("cambridge-") || !testId?.startsWith("test-")) {
    return null;
  }
  return { setId, testId };
}

function sectionKeyFromCard(card: IeltsHubCard): string | null {
  if (card.kind !== "section") return null;
  const idx = card.id.indexOf("|");
  if (idx < 0) return null;
  return card.id.slice(idx + 1);
}

function formatScore(
  correct: number | null,
  total: number | null,
  band: number | null,
): Pick<IeltsHubCardProgress, "primary" | "secondary"> {
  const score =
    correct != null && total != null && total > 0
      ? `${correct}/${total}`
      : null;
  const bandLabel = band != null ? `Band ${band}` : null;
  if (score && bandLabel) {
    return { primary: score, secondary: bandLabel };
  }
  if (bandLabel) return { primary: bandLabel };
  if (score) {
    const pct = Math.round((correct! / total!) * 100);
    return { primary: `${pct}%` };
  }
  return { primary: "Done" };
}

function partQuestionRange(
  skill: "reading" | "listening",
  part: number,
): { start: number; count: number } {
  if (skill === "reading") {
    const idx = part - 1;
    return {
      start: READING_PART_STARTS[idx] ?? 1,
      count: READING_PART_COUNTS[idx] ?? 13,
    };
  }
  return { start: (part - 1) * 10 + 1, count: 10 };
}

function countAnsweredInPart(
  answers: Record<number, string>,
  start: number,
  count: number,
): number {
  let n = 0;
  for (let q = start; q < start + count; q++) {
    if ((answers[q] ?? "").trim()) n++;
  }
  return n;
}

function readingListeningProgress(
  card: IeltsHubCard,
  entry: ReadingProgressEntry | ListeningProgressEntry | undefined,
  partCount: number,
): IeltsHubCardProgress | null {
  if (!entry) return null;
  const status = getIeltsExamHubStatus(entry);

  if (card.kind === "section") {
    const sectionKey = sectionKeyFromCard(card);
    const done =
      sectionKey != null &&
      (entry.completedSectionKeys?.includes(sectionKey) ?? false);
    if (!done && status === "not_started") return null;
    if (done) {
      return { status: "done_strong", primary: "Done" };
    }
  }

  if (card.kind === "passage" && card.part) {
    const skill = card.skill as "reading" | "listening";
    const partDone = Boolean(entry.partsCompleted & (1 << (card.part - 1)));
    const { start, count } = partQuestionRange(skill, card.part);
    const answered = countAnsweredInPart(entry.answers, start, count);

    if (status !== "not_started" && status !== "in_progress") {
      if (answered > 0 || partDone) {
        return { status, primary: "Done" };
      }
      return null;
    }

    if (partDone) {
      return { status: "done_mid", primary: "Done" };
    }

    if (answered > 0) {
      return {
        status: "in_progress",
        primary: `${answered}/${count}`,
      };
    }

    return null;
  }

  if (card.kind === "full") {
    if (status === "not_started") return null;
    if (status === "in_progress") {
      const parts = countCompletedParts(entry.partsCompleted, partCount);
      return { status, primary: `${parts}/${partCount}` };
    }
    const { primary, secondary } = formatScore(
      entry.correctCount,
      entry.totalCount,
      entry.band,
    );
    return { status, primary, secondary };
  }

  return null;
}

function writingProgress(
  card: IeltsHubCard,
  entry: WritingProgressEntry | undefined,
): IeltsHubCardProgress | null {
  if (!entry) return null;
  const status = getWritingHubStatus(entry);
  if (status === "not_started") return null;

  const tasks = countWritingCompletedTasks(entry.tasksCompleted);
  if (card.kind === "section" && card.part) {
    const taskDone = Boolean(entry.tasksCompleted & (1 << (card.part - 1)));
    if (!taskDone && status === "in_progress") {
      return { status, primary: "Draft" };
    }
    if (taskDone) {
      return { status: "done_strong", primary: "Done" };
    }
    return null;
  }

  if (status === "in_progress") {
    return { status, primary: `${tasks}/${WRITING_TASK_COUNT}` };
  }
  return { status: "done_strong", primary: "Completed" };
}

export function resolveIeltsHubCardProgress(
  card: IeltsHubCard,
  maps: {
    reading: Map<string, ReadingProgressEntry>;
    listening: Map<string, ListeningProgressEntry>;
    writing: Map<string, WritingProgressEntry>;
  },
): IeltsHubCardProgress | null {
  const ids = testKeyFromCard(card);
  if (!ids) return null;
  const key = `${ids.setId}:${ids.testId}`;

  switch (card.skill) {
    case "reading":
      return readingListeningProgress(
        card,
        maps.reading.get(key),
        READING_PART_COUNT,
      );
    case "listening":
      return readingListeningProgress(
        card,
        maps.listening.get(key),
        LISTENING_PART_COUNT,
      );
    case "writing":
      return writingProgress(card, maps.writing.get(key));
    default:
      return null;
  }
}

export function ieltsHubProgressBadgeClass(
  status: IeltsExamHubStatus,
): string {
  switch (status) {
    case "in_progress":
      return "bg-amber-500/95 text-white";
    case "done_strong":
      return "bg-emerald-600/95 text-white";
    case "done_mid":
      return "bg-lime-600/95 text-white";
    case "done_weak":
      return "bg-orange-500/95 text-white";
    default:
      return "bg-zinc-700/90 text-white";
  }
}
