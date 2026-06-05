import type { ExamSegment } from "@/lib/ielts-speaking-exam-segments";
import { parsePart2Cue } from "@/lib/ielts-speaking-exam-segments";
import {
  partTransitionAtIndex,
  PART_INTRO,
  type PartTransitionKind,
} from "@/lib/ielts-speaking-examiner-tts";
import type { MockScoreAggregate } from "@/lib/ielts-speaking-mock-score";
import { camTopicId } from "@/lib/speaking-cam-questions";
import { saveDraft } from "@/lib/ielts-speaking-storage";
import { uploadSpeakingClip } from "@/lib/ielts-speaking-recorder";

export type CamMockConversationTurn = {
  id: string;
  role: "examiner" | "candidate";
  part: "1" | "2" | "3";
  label: string;
  text: string;
  /** Per-answer clip when full mock was saved question-by-question (backfill). */
  audioUrl?: string | null;
};

export type CamMockSessionPayload = {
  setId: string;
  testId: string;
  topicName: string;
  conversation: CamMockConversationTurn[];
  overallBand: number | null;
  completedAt: string;
  audioPath?: string;
  shareId?: string;
  fullTranscript: string;
};

export function camMockSessionId(setId: string, testId: string): string {
  return `${camTopicId(setId, testId)}:mock`;
}

export function parseCamMockSessionId(
  questionId: string,
): { setId: string; testId: string } | null {
  const m = questionId.match(/^cam:([^:]+):([^:]+):mock$/);
  if (!m) return null;
  return { setId: m[1]!, testId: m[2]! };
}

function transitionText(kind: PartTransitionKind): string {
  if (kind === "welcome_part1") {
    return `${PART_INTRO.welcome_mock} ${PART_INTRO.welcome_part1}`;
  }
  return PART_INTRO[kind];
}

function partFromKind(kind: ExamSegment["kind"]): "1" | "2" | "3" {
  if (kind === "part1") return "1";
  if (kind === "part3") return "3";
  return "2";
}

export function buildCamMockConversation(
  segments: ExamSegment[],
  getTranscript: (segmentKey: string) => string,
): CamMockConversationTurn[] {
  const turns: CamMockConversationTurn[] = [];
  let turnIndex = 0;

  const push = (
    role: "examiner" | "candidate",
    seg: ExamSegment,
    label: string,
    text: string,
  ) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    turns.push({
      id: `turn-${turnIndex++}`,
      role,
      part: partFromKind(seg.kind),
      label,
      text: trimmed,
    });
  };

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i]!;
    const transition = partTransitionAtIndex(segments, i);
    if (transition) {
      push("examiner", seg, "Examiner", transitionText(transition));
    }

    if (seg.kind === "part2_prep") {
      const cue = parsePart2Cue(seg.question.text);
      const bullets =
        cue.points.length > 0
          ? `\n${cue.points.map((p) => `· ${p}`).join("\n")}`
          : "";
      push(
        "examiner",
        seg,
        seg.progressLabel,
        `${cue.question}${bullets}`,
      );
    } else if (seg.kind === "part2_speak") {
      if (transition !== "part2_speak_start") {
        push("examiner", seg, seg.progressLabel, PART_INTRO.part2_speak_start);
      }
      const cue = parsePart2Cue(seg.question.text);
      push("examiner", seg, seg.progressLabel, cue.question);
    } else {
      push("examiner", seg, seg.progressLabel, seg.question.text);
    }

    if (seg.recordsAudio) {
      const answer = getTranscript(seg.segmentKey);
      if (answer) {
        push("candidate", seg, "You", answer);
      }
    }
  }

  return turns;
}

export function concatenateExamAudioBlobs(
  blobs: { blob: Blob; blobMime: string }[],
): { blob: Blob; blobMime: string; fileExt: string } | null {
  const usable = blobs.filter((b) => b.blob.size > 200);
  if (usable.length === 0) return null;
  const blobMime = usable[0]!.blobMime;
  const fileExt = blobMime.includes("mp4")
    ? "m4a"
    : blobMime.includes("ogg")
      ? "ogg"
      : "webm";
  const blob = new Blob(
    usable.map((b) => b.blob),
    { type: blobMime },
  );
  if (blob.size < 200) return null;
  return { blob, blobMime, fileExt };
}

export function conversationToTranscript(turns: CamMockConversationTurn[]): string {
  return turns
    .map((t) => `${t.role === "examiner" ? "Examiner" : "Candidate"}: ${t.text}`)
    .join("\n\n");
}

export async function persistCamMockSession(input: {
  setId: string;
  testId: string;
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
}): Promise<void> {
  const conversation = buildCamMockConversation(
    input.segments,
    input.getTranscript,
  );
  const fullTranscript = conversationToTranscript(conversation);
  const sessionId = camMockSessionId(input.setId, input.testId);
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
      console.warn("cam mock session audio upload", e);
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

export function parseCamMockSessionMeta(meta: unknown): {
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
    ? (m.mockConversation as CamMockConversationTurn[]).filter(
        (t) =>
          t &&
          typeof t === "object" &&
          (t.role === "examiner" || t.role === "candidate") &&
          typeof t.text === "string",
      )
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
