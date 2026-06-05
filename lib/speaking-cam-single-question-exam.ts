import type { SpeakingPartContent } from "@/lib/speaking-cam-content";
import type { GeneratedSpeakingExam } from "@/lib/ielts-speaking-exam-segments";
import {
  camExamFromContent,
  camQuestionId,
} from "@/lib/speaking-cam-questions";

/** One Cam question as a mini exam (Part 2 includes prep + speak segments). */
export function camSingleQuestionExam(
  setId: string,
  testId: string,
  content: SpeakingPartContent,
  topicName: string,
  part: "1" | "2" | "3",
  number: number,
): GeneratedSpeakingExam {
  const full = camExamFromContent(setId, testId, content, topicName);
  const qid = camQuestionId(setId, testId, part, number);
  const pick = (list: typeof full.part1) => list.filter((q) => q.id === qid);
  return {
    part1: part === "1" ? pick(full.part1) : [],
    part2: part === "2" ? pick(full.part2) : [],
    part3: part === "3" ? pick(full.part3) : [],
  };
}
