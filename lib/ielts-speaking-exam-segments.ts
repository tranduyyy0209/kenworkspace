import type { SpeakingQuestionWithTopic } from "@/lib/ielts-speaking-storage";

export const SPEAKING_EXAM_TIMING = {
  /** Legacy per-question caps (practice-only single-question mode). */
  part1AnswerSec: 25,
  part3AnswerSec: 40,
  part2PrepSec: 60,
  part2SpeakSec: 120,
  /** Full mock — part-level budgets (real-exam pacing). */
  part1BudgetSec: 300,
  part3BudgetSec: 300,
  /** Per-turn safety caps inside a part budget. */
  part1MaxTurnSec: 45,
  part3MaxTurnSec: 90,
  /** End turn after this much silence once speech started. */
  silenceEndTurnMs: 4500,
  /** Single-question practice — extra patient (thinking pauses are normal). */
  practiceSilenceEndTurnMs: 6000,
  minSpeechBeforeSilenceMs: 1500,
  /** After recording starts, never end on silence until this grace elapses. */
  thinkGraceMs: 3500,
  practiceThinkGraceMs: 5000,
  /** Brief pause between turns (conversation handoff). */
  transitionSec: 0.35,
  /** Pause after examiner finishes before candidate speaks. */
  handoffAfterExaminerSec: 1,
  /** Spoken when Part 2 long turn ends early or at cap. */
  part2SpeakClosing: "That's fine. Thank you.",
  /** Examiner TTS — slightly faster than default browser 1.0 (0.88 felt too slow). */
  examinerSpeechRate: 1.05,
} as const;

/** Full mock: fixed question list + part transitions (no AI follow-ups). */
export function isConversationalExamMode(_practiceOnly: boolean): boolean {
  return false;
}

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

const YOU_SHOULD_SAY_RE = /^you should say:?\s*$/i;

function stripLeadingNumber(line: string): string {
  return line.replace(/^\d+[\.\)]\s*/, "").trim();
}

export function parsePart2Cue(text: string): {
  question: string;
  points: string[];
} {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized
    .split("\n")
    .map((s) => stripLeadingNumber(s.trim()))
    .filter(Boolean);
  if (lines.length === 0) return { question: text.trim(), points: [] };
  if (lines.length === 1) return { question: lines[0], points: [] };

  const question = lines[0];
  let startIdx = 1;
  if (YOU_SHOULD_SAY_RE.test(lines[startIdx] ?? "")) {
    startIdx = 2;
  }

  const points = lines
    .slice(startIdx)
    .filter((p) => !YOU_SHOULD_SAY_RE.test(p));

  return { question, points };
}

/** Plain-text cue card (exam screen / TTS companion layout). */
export function formatPart2CueCardText(cue: {
  question: string;
  points: string[];
}): string {
  if (!cue.points.length) return cue.question;
  return `${cue.question}\n\nYou should say:\n${cue.points.map((p) => `· ${p}`).join("\n")}`;
}
