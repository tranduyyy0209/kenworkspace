import { engnovateListeningAudioCandidates } from "./listening-audio-engnovate";

const AUDIO_BASE_URL = "https://pub-07cb27fc21e14030b9a45e98dc04b6ee.r2.dev";

function path(book: number, test: number, part: number): string {
  return `audios/cambridge-${book}/test-${test}/part-${part}.mp3`;
}

export type AudioSet = { cambridgeNumber: number; customAudioUrl?: string };
export type AudioTest = { testNumber: number };

export function getListeningAudioUrlsFromMeta(
  set: AudioSet,
  test: AudioTest,
  part: number,
): string[] {
  if (set.customAudioUrl) {
    return [set.customAudioUrl];
  }
  const book = set.cambridgeNumber;
  const t = test.testNumber;
  const seen = new Set<string>();
  const out: string[] = [];
  const engnovate = engnovateListeningAudioCandidates(book, t, part);

  // R2 part-4 files are missing for Cam 20 — prefer working Engnovate URLs first.
  if (book === 20 && part === 4) {
    for (const u of engnovate) {
      if (!seen.has(u)) {
        seen.add(u);
        out.push(u);
      }
    }
  }

  if (AUDIO_BASE_URL) {
    const base = AUDIO_BASE_URL.replace(/\/$/, "");
    const primary = `${base}/cambridge-${book}/test-${t}/part-${part}.mp3`;
    if (!seen.has(primary)) {
      seen.add(primary);
      out.push(primary);
    }
  } else {
    const local = `/${path(book, t, part)}`;
    if (!seen.has(local)) {
      seen.add(local);
      out.push(local);
    }
  }

  for (const u of engnovate) {
    if (!seen.has(u)) {
      seen.add(u);
      out.push(u);
    }
  }
  return out;
}
