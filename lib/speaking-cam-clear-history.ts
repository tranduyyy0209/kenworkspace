import { parseRecordingClips } from "@/lib/ielts-speaking-recordings";

function audioPathsFromPracticeMeta(meta: unknown): string[] {
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) return [];
  const m = meta as { lastAudioPath?: string; mockAudioPath?: string };
  const paths: string[] = [];
  if (typeof m.lastAudioPath === "string" && m.lastAudioPath.trim()) {
    paths.push(m.lastAudioPath.trim());
  }
  if (typeof m.mockAudioPath === "string" && m.mockAudioPath.trim()) {
    paths.push(m.mockAudioPath.trim());
  }
  for (const clip of parseRecordingClips(meta)) {
    if (clip.audioPath && !clip.audioPath.startsWith("local-")) {
      paths.push(clip.audioPath);
    }
  }
  return paths;
}

function audioPathsFromHistory(history: unknown): string[] {
  if (!Array.isArray(history)) return [];
  const paths: string[] = [];
  for (const item of history) {
    if (!item || typeof item !== "object") continue;
    const h = item as { audioPath?: string };
    if (typeof h.audioPath === "string" && h.audioPath.trim()) {
      paths.push(h.audioPath.trim());
    }
  }
  return paths;
}

export function collectCamTestAudioPaths(input: {
  practiceRows: { meta?: unknown; history?: unknown }[];
  shareRows: { audio_path?: string | null }[];
}): string[] {
  const paths = new Set<string>();
  for (const row of input.practiceRows) {
    for (const p of audioPathsFromPracticeMeta(row.meta)) paths.add(p);
    for (const p of audioPathsFromHistory(row.history)) paths.add(p);
  }
  for (const row of input.shareRows) {
    if (row.audio_path?.trim()) paths.add(row.audio_path.trim());
  }
  return [...paths];
}

export function camTestQuestionPrefix(setId: string, testId: string): string {
  return `cam:${setId}:${testId}:`;
}
