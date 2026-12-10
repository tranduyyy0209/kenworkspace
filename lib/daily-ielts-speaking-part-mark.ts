import type { GeneratedSpeakingExam } from "@/lib/ielts-speaking-exam-segments";
import { markSpeakingPracticeDailyTask } from "@/lib/daily-ielts-speaking-task";
import {
  getPracticeRecord,
  type SpeakingPart,
  type SpeakingQuestionWithTopic,
} from "@/lib/ielts-speaking-storage";

type ProgressRow = { id: string; part: string };
type ProgressMap = Record<string, { hasRecording?: boolean }>;

export function parseCamQuestionMeta(questionId: string): {
  setId: string;
  testId: string;
  part: SpeakingPart;
} | null {
  const m = questionId.match(/^cam:([^:]+):([^:]+):p([123]):q\d+$/);
  if (!m) return null;
  const part = m[3];
  if (part !== "1" && part !== "2" && part !== "3") return null;
  return { setId: m[1]!, testId: m[2]!, part };
}

export function isSpeakingPartFullyRecorded(
  questions: ProgressRow[],
  byQuestionId: ProgressMap,
  part: SpeakingPart,
): boolean {
  const inPart = questions.filter((q) => q.part === part);
  if (inPart.length === 0) return false;
  return inPart.every((q) => Boolean(byQuestionId[q.id]?.hasRecording));
}

async function fetchCamProgress(
  setId: string,
  testId: string,
  topicName: string,
): Promise<{ questions: ProgressRow[]; byQuestionId: ProgressMap } | null> {
  try {
    const res = await fetch(
      `/api/ielts-speaking/cam-progress?setId=${encodeURIComponent(setId)}&testId=${encodeURIComponent(testId)}&topicName=${encodeURIComponent(topicName)}`,
    );
    const data = await res.json();
    if (!res.ok || !data.byQuestionId) return null;
    return {
      questions: Array.isArray(data.questions) ? data.questions : [],
      byQuestionId: data.byQuestionId as ProgressMap,
    };
  } catch {
    return null;
  }
}

async function fetchTopicProgress(
  topicId: string,
): Promise<{ questions: ProgressRow[]; byQuestionId: ProgressMap } | null> {
  try {
    const res = await fetch(
      `/api/ielts-speaking/topic-progress?topicId=${encodeURIComponent(topicId)}`,
    );
    const data = await res.json();
    if (!res.ok || !data.byQuestionId) return null;
    return {
      questions: Array.isArray(data.questions) ? data.questions : [],
      byQuestionId: data.byQuestionId as ProgressMap,
    };
  } catch {
    return null;
  }
}

/** Every question of Part 1, 2 and 3 has a recording (the daily task counts one full test, not one part). */
export function isSpeakingTestFullyRecorded(
  questions: ProgressRow[],
  byQuestionId: ProgressMap,
): boolean {
  return (["1", "2", "3"] as const).every((p) =>
    isSpeakingPartFullyRecorded(questions, byQuestionId, p),
  );
}

/** Mark daily Speaking once the whole test (Parts 1–3) this question belongs to is recorded. */
export async function tryMarkSpeakingDailyTaskIfPartComplete(input: {
  questionId: string;
  topicId?: string;
  topicName?: string;
}): Promise<void> {
  const cam = parseCamQuestionMeta(input.questionId);
  let payload: { questions: ProgressRow[]; byQuestionId: ProgressMap } | null = null;
  let part: SpeakingPart | null = cam?.part ?? null;

  if (cam) {
    payload = await fetchCamProgress(cam.setId, cam.testId, input.topicName ?? "");
    part = cam.part;
  } else if (input.topicId) {
    payload = await fetchTopicProgress(input.topicId);
    const row = payload?.questions.find((q) => q.id === input.questionId);
    part = (row?.part === "2" || row?.part === "3" ? row.part : "1") as SpeakingPart;
  }

  if (!payload || !part) return;
  if (isSpeakingTestFullyRecorded(payload.questions, payload.byQuestionId)) {
    markSpeakingPracticeDailyTask();
  }
}

function examPartQuestions(
  exam: GeneratedSpeakingExam,
  part: SpeakingPart,
): SpeakingQuestionWithTopic[] {
  if (part === "1") return exam.part1;
  if (part === "2") return exam.part2;
  return exam.part3;
}

/**
 * Full mock: marks the daily task only when every question of the whole exam (Parts 1–3) has a
 * saved recording. `part` is the part just finished; the check still covers all three.
 */
export async function tryMarkSpeakingDailyTaskIfExamPartComplete(
  exam: GeneratedSpeakingExam,
  part: SpeakingPart,
): Promise<void> {
  if ((["1", "2", "3"] as const).some((p) => examPartQuestions(exam, p).length === 0)) return;
  const questions = [...exam.part1, ...exam.part2, ...exam.part3];
  void part;

  const first = questions[0]!;
  const cam = parseCamQuestionMeta(first.id);
  const sameCam =
    cam &&
    questions.every(
      (q) =>
        parseCamQuestionMeta(q.id)?.setId === cam.setId &&
        parseCamQuestionMeta(q.id)?.testId === cam.testId,
    );

  if (sameCam && cam) {
    await tryMarkSpeakingDailyTaskIfPartComplete({
      questionId: first.id,
      topicName: first.topicName,
    });
    return;
  }

  const checks = await Promise.all(
    questions.map(async (q) => {
      const rec = await getPracticeRecord(q.id);
      return Boolean(rec.meta?.lastAudioPath);
    }),
  );
  if (checks.every(Boolean)) {
    markSpeakingPracticeDailyTask();
  }
}
