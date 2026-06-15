import type { SpeakingQuestionWithTopic } from "@/lib/ielts-speaking-storage";

export type SpeakingCustomExamConfig = {
  topicIds: string[];
  part1Count: number;
  part3Count: number;
};

export type SpeakingGeneratedExam = {
  part1: SpeakingQuestionWithTopic[];
  part2: SpeakingQuestionWithTopic[];
  part3: SpeakingQuestionWithTopic[];
};

export const SPEAKING_EXAM_DEFAULTS = {
  part1Count: 6,
  part3Count: 6,
  part2Count: 1,
} as const;

export function randomPick<T>(arr: T[], count: number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy.slice(0, Math.min(count, copy.length));
}

function filterByTopics(
  questions: SpeakingQuestionWithTopic[],
  topicIds: string[],
): SpeakingQuestionWithTopic[] {
  if (topicIds.length === 0) return questions;
  const set = new Set(topicIds);
  return questions.filter((q) => set.has(q.topicId));
}

export function generateSpeakingCustomExam(
  pool: {
    part1: SpeakingQuestionWithTopic[];
    part2: SpeakingQuestionWithTopic[];
    part3: SpeakingQuestionWithTopic[];
  },
  config: SpeakingCustomExamConfig,
): SpeakingGeneratedExam {
  const p1Pool = filterByTopics(pool.part1, config.topicIds);
  const p2Pool = filterByTopics(pool.part2, config.topicIds);
  const p3Pool = filterByTopics(pool.part3, config.topicIds);

  return {
    part1: randomPick(p1Pool, config.part1Count),
    part2: randomPick(p2Pool, SPEAKING_EXAM_DEFAULTS.part2Count),
    part3: randomPick(p3Pool, config.part3Count),
  };
}

export function speakingExamPoolStats(
  pool: {
    part1: SpeakingQuestionWithTopic[];
    part2: SpeakingQuestionWithTopic[];
    part3: SpeakingQuestionWithTopic[];
  },
  topicIds: string[],
) {
  const p1 = filterByTopics(pool.part1, topicIds).length;
  const p2 = filterByTopics(pool.part2, topicIds).length;
  const p3 = filterByTopics(pool.part3, topicIds).length;
  return { part1: p1, part2: p2, part3: p3, total: p1 + p2 + p3 };
}

export function clampExamPartCount(value: number, max: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(1, Math.min(Math.floor(value), Math.max(1, max)));
}
