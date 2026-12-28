/**
 * The recordings of one part as a single WAV for the pronunciation examiner. Recordings are
 * WebM / MP4, which the listening model does not take, so the browser converts them.
 */

const RATE = 16_000;
/** Enough to judge pronunciation, and well under the server's upload limit (2.4 MB). */
const MAX_SECONDS = 75;
const GAP_SECONDS = 0.4;

/** A quiet microphone is brought up to a normal level; never past full volume. */
function levelled(samples: Float32Array): Float32Array {
  let peak = 0;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  const gain = peak > 0.01 ? Math.min(8, 0.9 / peak) : 1;
  return gain > 1 ? samples.map((s) => s * gain) : samples;
}

async function fetchRecording(audioPath: string): Promise<ArrayBuffer> {
  const res = await fetch(`/api/ielts-speaking/audio-url?path=${encodeURIComponent(audioPath)}`);
  const { url } = (await res.json()) as { url?: string };
  if (!url) throw new Error("no recording url");
  const audio = await fetch(url);
  if (!audio.ok) throw new Error(`recording HTTP ${audio.status}`);
  return audio.arrayBuffer();
}

function encodeWav(samples: Float32Array): Blob {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true));
  return new Blob([view], { type: "audio/wav" });
}

/** One recording just made, as a WAV; null when it cannot be read. */
export async function recordingWav(blob: Blob): Promise<Blob | null> {
  try {
    const audio = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await blob.arrayBuffer());
    return encodeWav(levelled(audio.getChannelData(0)));
  } catch {
    return null;
  }
}

/** Null when none of the recordings can be read: pronunciation is then only estimated. */
export async function speakingPartWav(audioPaths: string[]): Promise<Blob | null> {
  if (audioPaths.length === 0 || typeof OfflineAudioContext === "undefined") return null;
  // decodeAudioData resamples to the rate of its context, and needs no click to run here.
  const decoder = new OfflineAudioContext(1, 1, RATE);
  const decoded = await Promise.allSettled(
    audioPaths.map(async (path) => decoder.decodeAudioData(await fetchRecording(path))),
  );
  const clips = decoded.flatMap((d) => {
    if (d.status === "fulfilled") return [levelled(d.value.getChannelData(0))];
    console.warn("[speaking] recording not readable", d.reason);
    return [];
  });
  if (clips.length === 0) return null;

  // Shared evenly; what a short answer does not use goes to the longer ones.
  let left = MAX_SECONDS * RATE;
  const share = new Map<Float32Array, number>();
  [...clips]
    .sort((a, b) => a.length - b.length)
    .forEach((clip, i, all) => {
      const take = Math.min(clip.length, Math.floor(left / (all.length - i)));
      share.set(clip, take);
      left -= take;
    });
  const gap = Math.round(GAP_SECONDS * RATE);
  const out = new Float32Array(clips.reduce((n, c) => n + share.get(c)! + gap, 0));
  let at = 0;
  for (const clip of clips) {
    out.set(clip.subarray(0, share.get(clip)!), at);
    at += share.get(clip)! + gap;
  }
  return encodeWav(out);
}
