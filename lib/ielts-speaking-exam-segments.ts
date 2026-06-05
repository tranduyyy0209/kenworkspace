import type { SpeakingQuestionWithTopic } from "@/lib/ielts-speaking-storage";

export const SPEAKING_EXAM_TIMING = {
  part1AnswerSec: 25,
  part3AnswerSec: 40,
  part2PrepSec: 60,
  part2SpeakSec: 120,
  /** Brief pause between turns (conversation handoff). */
  transitionSec: 1.2,
  /** Pause after examiner finishes before candidate speaks. */
  handoffAfterExaminerSec: 0.7,
} as const;

export type ExamSegmentKind = "part1" | "part2_prep" | "part2_speak" | "part3";

export type ExamSegment = {
  segmentKey: string;
  question: SpeakingQuestionWithTopic;
  kind: ExamSegmentKind;
  durationSec: number;
  recordsAudio: boolean;
  progressLabel: string;
};

export type GeneratedSpeakingExam = {
  part1: SpeakingQuestionWithTopic[];
  part2: SpeakingQuestionWithTopic[];
  part3: SpeakingQuestionWithTopic[];
};

export function buildSpeakingExamSegments(
  exam: GeneratedSpeakingExam,
): ExamSegment[] {
  const segments: ExamSegment[] = [];

  exam.part1.forEach((q, i) => {
    segments.push({
      segmentKey: `${q.id}:part1:${i}`,
      question: q,
      kind: "part1",
      durationSec: SPEAKING_EXAM_TIMING.part1AnswerSec,
      recordsAudio: true,
      progressLabel: `Part 1 · ${i + 1}`,
    });
  });

  exam.part2.forEach((q) => {
    segments.push({
      segmentKey: `${q.id}:part2_prep`,
      question: q,
      kind: "part2_prep",
      durationSec: SPEAKING_EXAM_TIMING.part2PrepSec,
      recordsAudio: false,
      progressLabel: "Part 2 · Prep",
    });
    segments.push({
      segmentKey: `${q.id}:part2_speak`,
      question: q,
      kind: "part2_speak",
      durationSec: SPEAKING_EXAM_TIMING.part2SpeakSec,
      recordsAudio: true,
      progressLabel: "Part 2 · Speak",
    });
  });

  exam.part3.forEach((q, i) => {
    segments.push({
      segmentKey: `${q.id}:part3:${i}`,
      question: q,
      kind: "part3",
      durationSec: SPEAKING_EXAM_TIMING.part3AnswerSec,
      recordsAudio: true,
      progressLabel: `Part 3 · ${i + 1}`,
    });
  });

  return segments;
}

export function parsePart2Cue(text: string): {
  question: string;
  points: string[];
} {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  if (lines.length === 0) return { question: text, points: [] };
  if (lines.length === 1) return { question: lines[0], points: [] };
  return { question: lines[0], points: lines.slice(1) };
}
