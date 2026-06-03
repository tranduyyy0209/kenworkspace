/** One uploaded mic take for a speaking question (stored in practice meta). */
export type SpeakingRecordingClip = {
  id: string;
  audioPath: string;
  clipText: string;
  durationSec?: number;
  recordedAt: string;
};

export const MAX_SPEAKING_RECORDINGS_PER_QUESTION = 12;

export function clipIdFromAudioPath(audioPath: string): string {
  return audioPath;
}

export function mergeRecordingClips(
  existing: SpeakingRecordingClip[] | undefined,
  clip: SpeakingRecordingClip,
): SpeakingRecordingClip[] {
  const without = (existing ?? []).filter((c) => c.id !== clip.id);
  return [clip, ...without].slice(0, MAX_SPEAKING_RECORDINGS_PER_QUESTION);
}

export function removeRecordingClip(
  existing: SpeakingRecordingClip[] | undefined,
  clipId: string,
): SpeakingRecordingClip[] {
  return (existing ?? []).filter((c) => c.id !== clipId);
}

export function parseRecordingClips(meta: unknown): SpeakingRecordingClip[] {
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) return [];
  const raw = (meta as { recordings?: unknown }).recordings;
  if (!Array.isArray(raw)) return [];
  const out: SpeakingRecordingClip[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const audioPath =
      typeof r.audioPath === "string" ? r.audioPath : typeof r.id === "string" ? r.id : "";
    if (!audioPath) continue;
    const clipText = typeof r.clipText === "string" ? r.clipText : "";
    const recordedAt =
      typeof r.recordedAt === "string" ? r.recordedAt : new Date(0).toISOString();
    out.push({
      id: typeof r.id === "string" ? r.id : audioPath,
      audioPath,
      clipText,
      durationSec: typeof r.durationSec === "number" ? r.durationSec : undefined,
      recordedAt,
    });
  }
  return out.slice(0, MAX_SPEAKING_RECORDINGS_PER_QUESTION);
}
