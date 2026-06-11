import type { SpeakingPartContent } from "@/lib/speaking-cam-content";
import type { GeneratedSpeakingExam } from "@/lib/ielts-speaking-exam-segments";
import type {
  SpeakingPart,
  SpeakingQuestion,
  SpeakingQuestionWithTopic,
} from "@/lib/ielts-speaking-storage";

/** setId/testId may contain colons; suffix is always :pN:qN */
const CAM_QUESTION_ID_RE = /^cam:.+:p[123]:q\d+$/;

/** True for ids produced by {@link camQuestionId}. */
export function isCamQuestionId(id: string): boolean {
  return CAM_QUESTION_ID_RE.test(id);
}

/** Stable id for Cam speaking practice + shares (not DB uuid). */
export function camQuestionId(
  setId: string,
  testId: string,
  part: SpeakingPart,
  number: number,
): string {
  return `cam:${setId}:${testId}:p${part}:q${number}`;
}

export function camTopicId(setId: string, testId: string): string {
  return `cam:${setId}:${testId}`;
}

export function camQuestionsFromContent(
  setId: string,
  testId: string,
  content: SpeakingPartContent,
  topicName: string,
): SpeakingQuestionWithTopic[] {
  const topicId = camTopicId(setId, testId);
  const createdAt = new Date(0).toISOString();
  const out: SpeakingQuestionWithTopic[] = [];

  for (const q of content.part1) {
    out.push({
      id: camQuestionId(setId, testId, "1", q.number),
      topicId,
      text: q.text,
      part: "1",
      createdAt,
      topicName,
    });
  }
  for (const q of content.part2) {
    out.push({
      id: camQuestionId(setId, testId, "2", q.number),
      topicId,
      text: q.text,
      part: "2",
      createdAt,
      topicName,
    });
  }
  for (const q of content.part3) {
    out.push({
      id: camQuestionId(setId, testId, "3", q.number),
      topicId,
      text: q.text,
      part: "3",
      createdAt,
      topicName,
    });
  }
  return out;
}

/** True when this Cam question is the first in its part (plays part intro in practice). */
export function camIsFirstQuestionInPart(
  content: SpeakingPartContent,
  part: "1" | "2" | "3",
  number: number,
): boolean {
  const list =
    part === "1" ? content.part1 : part === "2" ? content.part2 : content.part3;
  return list[0]?.number === number;
}

export function camExamFromContent(
  setId: string,
  testId: string,
  content: SpeakingPartContent,
  topicName: string,
): GeneratedSpeakingExam {
  const all = camQuestionsFromContent(setId, testId, content, topicName);
  return {
    part1: all.filter((q) => q.part === "1"),
    part2: all.filter((q) => q.part === "2"),
    part3: all.filter((q) => q.part === "3"),
  };
}

export function camQuestionLabel(q: SpeakingQuestion): string {
  const m = q.id.match(/:p([123]):q(\d+)$/);
  if (!m) return q.text.slice(0, 40);
  return `Part ${m[1]} · Q${m[2]}`;
}

export function camTutorSharePath(setId: string, testId: string): string {
  return `/ielts-speaking/cam/${encodeURIComponent(setId)}/${encodeURIComponent(testId)}`;
}

/** Aggregated recording view for tutors (recordings only; notes live on the test page too). */
export function camRecordingsSharePath(setId: string, testId: string): string {
  return `/ielts-speaking/cam/share/${encodeURIComponent(setId)}/${encodeURIComponent(testId)}`;
}
