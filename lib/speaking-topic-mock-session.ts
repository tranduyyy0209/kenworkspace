import type { CamMockConversationTurn } from "@/lib/speaking-cam-mock-session";
import {
  buildCamMockConversation,
  concatenateExamAudioBlobs,
  conversationToTranscript,
} from "@/lib/speaking-cam-mock-session";
import type { ExamSegment } from "@/lib/ielts-speaking-exam-segments";
import type { MockScoreAggregate } from "@/lib/ielts-speaking-mock-score";
import { saveDraft } from "@/lib/ielts-speaking-storage";
import { uploadSpeakingClip } from "@/lib/ielts-speaking-recorder";

export function topicMockSessionId(topicId: string): string {
  return `topic:${topicId}:mock`;
}

export function parseTopicMockSessionId(
  questionId: string,
): { topicId: string } | null {
  const m = questionId.match(/^topic:([^:]+):mock$/);
  if (!m) return null;
  return { topicId: m[1]! };
}

export async function persistTopicMockSession(input: {
  topicId: string;
  topicName: string;
  segments: ExamSegment[];
  recordings: {
    seg: ExamSegment;
    blob: Blob;
    blobMime: string;
    fileExt: string;
    transcript: string;
  }[];
  mockResult: MockScoreAggregate;
  getTranscript: (segmentKey: string) => string;
  conversation?: CamMockConversationTurn[];
}): Promise<void> {
  const conversation =
    input.conversation ??
    buildCamMockConversation(input.segments, input.getTranscript);
  const fullTranscript = conversationToTranscript(conversation);
  const sessionId = topicMockSessionId(input.topicId);
  const completedAt = new Date().toISOString();
  const overallBand = input.mockResult.mockOverallBand;

  const merged = concatenateExamAudioBlobs(
    input.recordings.map((r) => ({ blob: r.blob, blobMime: r.blobMime })),
  );

  let audioPath: string | undefined;
  let shareId: string | undefined;

  if (merged && fullTranscript.trim()) {
    try {
      const uploaded = await uploadSpeakingClip({
        blob: merged.blob,
        blobMime: merged.blobMime,
        fileExt: merged.fileExt,
        questionId: sessionId,
        questionText: `${input.topicName} — full mock`,
        part: "2",
        topicName: input.topicName,
        priorTranscript: fullTranscript,
      });
      audioPath = uploaded.audioPath;
      shareId = uploaded.shareId;
    } catch (e) {
      console.warn("topic mock session audio upload", e);
    }
  }

  await saveDraft(sessionId, fullTranscript, {
    lastAudioPath: audioPath,
    shareId,
    mockSession: true,
    mockConversation: conversation,
    mockOverallBand: overallBand ?? undefined,
    mockCompletedAt: completedAt,
  });
}

export function parseTopicMockSessionMeta(meta: unknown): {
  conversation: CamMockConversationTurn[];
  overallBand: number | null;
  completedAt: string | null;
  audioPath: string | null;
  shareId: string | null;
} | null {
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) return null;
  const m = meta as Record<string, unknown>;
  if (m.mockSession !== true) return null;
  const conversation = Array.isArray(m.mockConversation)
    ? (m.mockConversation as CamMockConversationTurn[])
    : [];
  return {
    conversation,
    overallBand:
      typeof m.mockOverallBand === "number" ? m.mockOverallBand : null,
    completedAt:
      typeof m.mockCompletedAt === "string" ? m.mockCompletedAt : null,
    audioPath:
      typeof m.lastAudioPath === "string" ? m.lastAudioPath : null,
    shareId: typeof m.shareId === "string" ? m.shareId : null,
  };
}
