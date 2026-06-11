import type { SpeakingPartContent } from "@/lib/speaking-cam-content";
import type { GeneratedSpeakingExam } from "@/lib/ielts-speaking-exam-segments";
import type {
  SpeakingPart,
  SpeakingQuestion,
  SpeakingQuestionWithTopic,
} from "@/lib/ielts-speaking-storage";

export const TOPIC_SHARED_TEST_ID = "main";

export function topicSharePath(topicId: string): string {
  return `/ielts-speaking/topic/share/${encodeURIComponent(topicId)}`;
}

export function topicPracticePath(topicId: string): string {
  return `/ielts-speaking/${encodeURIComponent(topicId)}`;
}

export function questionsToPartContent(
  questions: SpeakingQuestion[],
): SpeakingPartContent {
  const byPart = (part: SpeakingPart) =>
    questions
      .filter((q) => q.part === part)
      .sort(
        (a, b) =>
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
      )
      .map((q, i) => ({ number: i + 1, text: q.text }));

  return {
    part1: byPart("1"),
    part2: byPart("2"),
    part3: byPart("3"),
  };
}

export type TopicPaginatedQuestion = {
  questionId: string;
  part: SpeakingPart;
  number: number;
  text: string;
  partTitle: string;
  indexInPart: number;
  partTotal: number;
};

export function buildTopicQuestionPages(
  questions: SpeakingQuestion[],
  partTitle: (part: SpeakingPart) => string,
): TopicPaginatedQuestion[] {
  const content = questionsToPartContent(questions);
  const idByPartNum = new Map<string, string>();
  for (const part of ["1", "2", "3"] as const) {
    const qs = questions
      .filter((q) => q.part === part)
      .sort(
        (a, b) =>
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
      );
    qs.forEach((q, i) => idByPartNum.set(`${part}:${i + 1}`, q.id));
  }

  const pages: TopicPaginatedQuestion[] = [];
  const pushPart = (
    part: SpeakingPart,
    items: { number: number; text: string }[],
  ) => {
    items.forEach((q, i) => {
      const questionId = idByPartNum.get(`${part}:${q.number}`) ?? "";
      pages.push({
        questionId,
        part,
        number: q.number,
        text: q.text,
        partTitle: partTitle(part),
        indexInPart: i + 1,
        partTotal: items.length,
      });
    });
  };
  pushPart("1", content.part1);
  pushPart("2", content.part2);
  pushPart("3", content.part3);
  return pages.filter((p) => p.questionId);
}

export function topicExamFromQuestions(
  questions: SpeakingQuestion[],
  topicName: string,
): GeneratedSpeakingExam {
  const withTopic: SpeakingQuestionWithTopic[] = questions.map((q) => ({
    ...q,
    topicName,
  }));
  return {
    part1: withTopic.filter((q) => q.part === "1"),
    part2: withTopic.filter((q) => q.part === "2"),
    part3: withTopic.filter((q) => q.part === "3"),
  };
}

export function topicIsFirstQuestionInPart(
  questions: SpeakingQuestion[],
  questionId: string,
): boolean {
  const q = questions.find((x) => x.id === questionId);
  if (!q) return false;
  const firstInPart = questions
    .filter((x) => x.part === q.part)
    .sort(
      (a, b) =>
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    )[0];
  return firstInPart?.id === questionId;
}

export function topicSingleQuestionExam(
  questions: SpeakingQuestion[],
  topicName: string,
  questionId: string,
): GeneratedSpeakingExam {
  const q = questions.find((x) => x.id === questionId);
  if (!q) return { part1: [], part2: [], part3: [] };
  const withTopic: SpeakingQuestionWithTopic = { ...q, topicName };
  return {
    part1: q.part === "1" ? [withTopic] : [],
    part2: q.part === "2" ? [withTopic] : [],
    part3: q.part === "3" ? [withTopic] : [],
  };
}
