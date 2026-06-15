import { formatIeltsBand } from "@/lib/ielts-writing-feedback";
import { parseStoredWritingFeedback } from "@/lib/ielts-writing-feedback-parse";
import type { IeltsExamHubStatus } from "@/lib/ielts-exam-progress-shared";
import type { IeltsHubCard } from "@/lib/ielts-hub-types";
import {
  getWritingHubStatus,
  type WritingProgressEntry,
} from "@/lib/writing-progress";

export type WritingCriterionScores = {
  overall: number;
  ta: number;
  cc: number;
  lr: number;
  gra: number;
};

export type WritingHubCardProgress = {
  status: IeltsExamHubStatus;
  scoredTasks: number;
  draftTasks: number;
  lastUpdated: string | null;
  task1: WritingCriterionScores | null;
  task2: WritingCriterionScores | null;
};

function criterionScores(raw: unknown): WritingCriterionScores | null {
  const fb = parseStoredWritingFeedback(raw);
  if (!fb) return null;
  const c = fb.criteria;
  return {
    overall: fb.overall_band,
    ta: c.task_achievement.band,
    cc: c.coherence_cohesion.band,
    lr: c.lexical_resource.band,
    gra: c.grammatical_range.band,
  };
}

function hasDraftHtml(html: string): boolean {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().length > 20;
}

export function resolveWritingHubCardProgress(
  card: IeltsHubCard,
  entry: WritingProgressEntry | undefined,
): WritingHubCardProgress | null {
  if (!entry) return null;

  const task1Scores = criterionScores(entry.feedback?.task1);
  const task2Scores = criterionScores(entry.feedback?.task2);
  const task1Draft = hasDraftHtml(entry.task1Html) && !task1Scores;
  const task2Draft = hasDraftHtml(entry.task2Html) && !task2Scores;
  const scoredTasks = (task1Scores ? 1 : 0) + (task2Scores ? 1 : 0);
  const draftTasks = (task1Draft ? 1 : 0) + (task2Draft ? 1 : 0);

  const status = getWritingHubStatus(entry);
  if (
    status === "not_started" &&
    scoredTasks === 0 &&
    draftTasks === 0
  ) {
    return null;
  }

  const base: WritingHubCardProgress = {
    status,
    scoredTasks,
    draftTasks,
    lastUpdated: entry.updatedAt || null,
    task1: task1Scores,
    task2: task2Scores,
  };

  if (card.kind === "section" && card.part === 1) {
    if (!task1Scores && !task1Draft && status === "not_started") return null;
    return {
      ...base,
      task2: null,
      scoredTasks: task1Scores ? 1 : 0,
      draftTasks: task1Draft ? 1 : 0,
    };
  }

  if (card.kind === "section" && card.part === 2) {
    if (!task2Scores && !task2Draft && status === "not_started") return null;
    return {
      ...base,
      task1: null,
      scoredTasks: task2Scores ? 1 : 0,
      draftTasks: task2Draft ? 1 : 0,
    };
  }

  if (scoredTasks === 0 && draftTasks === 0 && status === "not_started") {
    return null;
  }

  return base;
}

export function formatWritingHubRelativeTime(iso: string | null): string | null {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return null;
  const days = Math.floor((Date.now() - then) / (1000 * 60 * 60 * 24));
  if (days <= 0) return "Today";
  if (days === 1) return "1 day ago";
  if (days < 7) return `${days} days ago`;
  const weeks = Math.floor(days / 7);
  if (weeks === 1) return "1 week ago";
  if (weeks < 5) return `${weeks} weeks ago`;
  const months = Math.floor(days / 30);
  if (months <= 1) return "1 month ago";
  return `${months} months ago`;
}

export function formatWritingCriterionLine(scores: WritingCriterionScores): string {
  return `Band ${formatIeltsBand(scores.overall)}`;
}

export function writingScoresForCard(
  progress: WritingHubCardProgress,
  task?: number,
): WritingCriterionScores | null {
  if (task === 1) return progress.task1;
  if (task === 2) return progress.task2;
  return progress.task2 ?? progress.task1;
}
