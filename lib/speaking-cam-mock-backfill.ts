import { buildSpeakingExamSegments } from "@/lib/ielts-speaking-exam-segments";
import type { SpeakingPartContent } from "@/lib/speaking-cam-content";
import {
  buildCamMockConversation,
  type CamMockConversationTurn,
} from "@/lib/speaking-cam-mock-session";
import {
  camExamFromContent,
  camQuestionId,
} from "@/lib/speaking-cam-questions";
import { camQuestionHasMockRecording } from "@/lib/speaking-cam-recording-status";

export type CamRecordingBackfillItem = {
  questionId: string;
  part: "1" | "2" | "3";
  number: number;
  questionText: string;
  transcript: string;
  audioPath: string | null;
};

export function buildCamMockFromRecordings(input: {
  setId: string;
  testId: string;
  content: SpeakingPartContent;
  topicName: string;
  recordings: CamRecordingBackfillItem[];
}): {
  conversation: CamMockConversationTurn[];
  audioParts: { turnId: string; label: string; audioPath: string }[];
  recordedCount: number;
} {
  const exam = camExamFromContent(
    input.setId,
    input.testId,
    input.content,
    input.topicName,
  );
  const segments = buildSpeakingExamSegments(exam);
  const byQid = new Map(input.recordings.map((r) => [r.questionId, r]));

  const getTranscript = (segmentKey: string) => {
    const seg = segments.find((s) => s.segmentKey === segmentKey);
    if (!seg?.recordsAudio) return "";
    return byQid.get(seg.question.id)?.transcript?.trim() ?? "";
  };

  const conversation = buildCamMockConversation(segments, getTranscript).filter(
    (turn) => turn.role === "examiner" || turn.text.trim().length > 0,
  );

  const audioParts: { turnId: string; label: string; audioPath: string }[] = [];
  const candidateTurns = conversation.filter((t) => t.role === "candidate");
  let candidateIdx = 0;
  for (const seg of segments) {
    if (!seg.recordsAudio) continue;
    const rec = byQid.get(seg.question.id);
    if (!rec?.audioPath) continue;
    const turnId = `${seg.segmentKey}:candidate`;
    audioParts.push({
      turnId,
      label: seg.progressLabel,
      audioPath: rec.audioPath,
    });
    const turn = candidateTurns[candidateIdx];
    if (turn) {
      turn.id = turnId;
      candidateIdx += 1;
    }
  }

  return {
    conversation,
    audioParts,
    recordedCount: input.recordings.filter((r) => r.transcript || r.audioPath)
      .length,
  };
}

export function listCamRecordingItems(
  setId: string,
  testId: string,
  content: SpeakingPartContent,
  practiceById: Map<string, { draft?: string | null; meta?: unknown }>,
  sharesByQ: Map<string, { audio_path?: string | null; transcript?: string | null }>,
  opts?: { mockOnly?: boolean },
): CamRecordingBackfillItem[] {
  const items: CamRecordingBackfillItem[] = [];
  const pushPart = (
    part: "1" | "2" | "3",
    list: { number: number; text: string }[],
  ) => {
    for (const q of list) {
      const qid = camQuestionId(setId, testId, part, q.number);
      const practice = practiceById.get(qid);
      const share = sharesByQ.get(qid);
      if (opts?.mockOnly && !camQuestionHasMockRecording(practice, share)) {
        continue;
      }
      const transcript =
        (typeof share?.transcript === "string" && share.transcript.trim()) ||
        (typeof practice?.draft === "string" ? practice.draft.trim() : "");
      const audioPath = share?.audio_path ?? null;
      if (!transcript && !audioPath) continue;
      items.push({
        questionId: qid,
        part,
        number: q.number,
        questionText: q.text,
        transcript,
        audioPath,
      });
    }
  };
  pushPart("1", content.part1);
  pushPart("2", content.part2);
  pushPart("3", content.part3);
  return items;
}
