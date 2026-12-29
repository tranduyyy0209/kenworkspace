"use client";

import { fetchKokoroTtsUrl, kokoroTtsSupported, probeLocalKokoro } from "@/lib/kokoro-tts-client";
import { googleSpeechUrl, type GoogleAccent } from "@/components/ielts/mistakes/speak";

/** One spoken piece, its speaker in each voice maker, and the silence after it. */
export type DialogueSegment = { text: string; accent: GoogleAccent; kokoroVoice: string; pauseAfterMs: number };
export type DialogueAudio = { url: string; duration: number };

const SAMPLE_RATE = 24_000;
/** One loudness step. */
const FRAME = 120;
/** Quieter than this share of a clip's loudest part is silence. */
const SILENCE = 0.02;
/** From this share on, the ear counts it as part of the letter: pauses run between these points. */
const AUDIBLE = 0.05;
/** Kept around the speech, so a soft start or end (F, S, T) is not cut. */
const LEAD = Math.round(0.03 * SAMPLE_RATE);
const TAIL = Math.round(0.07 * SAMPLE_RATE);
const FADE_IN = Math.round(0.008 * SAMPLE_RATE);
const FADE_OUT = Math.round(0.03 * SAMPLE_RATE);
/** Silence before the first word: wireless headphones swallow the start of a sound. */
const LEAD_IN = Math.round(0.35 * SAMPLE_RATE);
/** Every clip is brought to about this loudness, so no letter is fainter than the next. */
const LOUDNESS = 0.2;

/**
 * Every piece from the same voice maker, or voice and pace would change in the middle
 * of a dialogue. Google first: Kokoro slurs letters read alone (E, R, T).
 */
async function clipUrls(segments: DialogueSegment[]): Promise<string[]> {
  const google = (s: DialogueSegment) =>
    googleSpeechUrl(s.text, s.accent).catch(() => googleSpeechUrl(s.text, s.accent));
  try {
    return await Promise.all(segments.map(google));
  } catch (e) {
    if (!kokoroTtsSupported() || !(await probeLocalKokoro())) throw e;
    return Promise.all(segments.map((s) => fetchKokoroTtsUrl(s.text, s.kokoroVoice)));
  }
}

type Clip = { data: Float32Array; audibleStart: number; audibleEnd: number };

/** The speech alone: silent edges off, soft edges, even loudness; and where it is heard. */
function cleanClip(raw: Float32Array): Clip {
  const loud: number[] = [];
  for (let at = 0; at < raw.length; at += FRAME) {
    const frame = raw.subarray(at, at + FRAME);
    loud.push(Math.sqrt(frame.reduce((sum, x) => sum + x * x, 0) / frame.length));
  }
  const peak = loud.reduce((m, x) => Math.max(m, x), 0);
  if (!peak) throw new Error("silent_clip");
  const span = (share: number) => {
    const heard = (x: number) => x >= peak * share;
    return [loud.findIndex(heard) * FRAME, (loud.findLastIndex(heard) + 1) * FRAME] as const;
  };
  const [first, last] = span(SILENCE);
  const [audibleStart, audibleEnd] = span(AUDIBLE);
  const from = Math.max(0, first - LEAD);
  const data = raw.slice(from, Math.min(raw.length, last + TAIL));
  const top = data.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  const gain = Math.min(LOUDNESS / peak, 0.97 / top);
  for (let i = 0; i < data.length; i++) {
    data[i]! *= gain * Math.min(1, i / FADE_IN, (data.length - 1 - i) / FADE_OUT);
  }
  return { data, audibleStart: audibleStart - from, audibleEnd: audibleEnd - from };
}

function encodeWav(samples: Float32Array): Blob {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, SAMPLE_RATE, true);
  v.setUint32(28, SAMPLE_RATE * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const x = Math.max(-1, Math.min(1, samples[i]!));
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}

const built = new Map<string, Promise<DialogueAudio>>();

/**
 * The whole dialogue as one audio file (so it can be sought): the cleaned pieces
 * joined with the given pauses.
 */
export function buildDialogueAudio(segments: DialogueSegment[]): Promise<DialogueAudio> {
  const key = segments.map((s) => `${s.accent}:${s.kokoroVoice}:${s.text}:${s.pauseAfterMs}`).join("|");
  const hit = built.get(key);
  if (hit) return hit;
  const job = (async () => {
    const urls = await clipUrls(segments);
    const ctx = new OfflineAudioContext(1, SAMPLE_RATE, SAMPLE_RATE);
    const clips = await Promise.all(
      urls.map(async (url) => {
        const audio = await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
        return cleanClip(audio.getChannelData(0));
      }),
    );
    const starts: number[] = [];
    let heardUntil = 0;
    clips.forEach((clip, i) => {
      const pause = i ? Math.round((segments[i - 1]!.pauseAfterMs / 1000) * SAMPLE_RATE) : LEAD_IN;
      const start = Math.max(0, heardUntil + pause - clip.audibleStart);
      starts.push(start);
      heardUntil = start + clip.audibleEnd;
    });
    const total = clips.reduce((n, clip, i) => Math.max(n, starts[i]! + clip.data.length), 0);
    const out = new Float32Array(total);
    // Added, not set: a fading end may reach into the soft start of the next piece.
    clips.forEach((clip, i) => clip.data.forEach((x, k) => (out[starts[i]! + k]! += x)));
    return { url: URL.createObjectURL(encodeWav(out)), duration: total / SAMPLE_RATE };
  })();
  job.catch(() => built.delete(key));
  built.set(key, job);
  return job;
}
