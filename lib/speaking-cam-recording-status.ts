import { parseRecordingClips } from "@/lib/ielts-speaking-recordings";

export type CamRecordingSource = "full_mock" | "practice";

type PracticeRow = {
  draft?: string | null;
  meta?: unknown;
  history?: unknown;
};

type ShareRow = {
  audio_path?: string | null;
  transcript?: string | null;
};

export function parseCamRecordingSource(meta: unknown): CamRecordingSource | null {
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) return null;
  const source = (meta as { recordingSource?: string }).recordingSource;
  if (source === "full_mock" || source === "practice") return source;
  return null;
}

/** Whether this Cam question has any saved recording (mock or practice). */
export function camQuestionHasRecording(
  practice: PracticeRow | undefined,
  share: ShareRow | undefined,
): boolean {
  if (share?.audio_path) return true;

  const meta =
    practice?.meta && typeof practice.meta === "object" && !Array.isArray(practice.meta)
      ? (practice.meta as Record<string, unknown>)
      : {};

  if (typeof meta.lastAudioPath === "string" && meta.lastAudioPath.trim()) {
    return true;
  }

  const clips = parseRecordingClips(meta);
  if (clips.some((c) => c.audioPath && !c.audioPath.startsWith("local-"))) {
    return true;
  }

  const history = Array.isArray(practice?.history) ? practice.history : [];
  for (const item of history) {
    if (!item || typeof item !== "object") continue;
    const h = item as { audioPath?: string; answer?: string };
    if (typeof h.audioPath === "string" && h.audioPath.trim()) return true;
  }

  if (share?.transcript?.trim()) return true;
  if (typeof practice?.draft === "string" && practice.draft.trim().length > 20) {
    return true;
  }

  return false;
}

/**
 * Per-question practice only — excludes clips saved during full mock.
 * Legacy rows without a source tag are treated as mock when the test has a mock session.
 */
export function camQuestionHasPracticeRecording(
  practice: PracticeRow | undefined,
  share: ShareRow | undefined,
  testHasMockSession = false,
): boolean {
  const source = parseCamRecordingSource(practice?.meta);
  if (source === "full_mock") return false;
  if (source === "practice") {
    return camQuestionHasRecording(practice, share);
  }
  if (testHasMockSession) return false;
  return camQuestionHasRecording(practice, share);
}

/** Full mock only — excludes per-question practice clips. */
export function camQuestionHasMockRecording(
  practice: PracticeRow | undefined,
  share: ShareRow | undefined,
): boolean {
  const source = parseCamRecordingSource(practice?.meta);
  if (source === "practice") return false;
  return camQuestionHasRecording(practice, share);
}
