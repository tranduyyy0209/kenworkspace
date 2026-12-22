"use client";

import { fetchKokoroTtsUrl, kokoroTtsSupported, probeLocalKokoro } from "@/lib/kokoro-tts-client";
import { googleSpeechUrl } from "@/components/ielts/mistakes/speak";

/**
 * One spoken piece and the silence after it. `letterPauseMs`: a spelt name or
 * number read in one go (Kokoro says letters clearly only in a row), with every
 * short pause inside it stretched to this length, as slow as the recordings.
 */
export type DialogueSegment = { text: string; voice: string; pauseAfterMs: number; letterPauseMs?: number };

const SAMPLE_RATE = 24_000;
/** Below this level a sample counts as silence (clip edges are trimmed). */
const SILENCE = 0.006;
/** Kept either side of the speech when trimming, so words do not clip. */
const EDGE_SEC = 0.04;

async function clipUrl(text: string, voice: string, rate: number): Promise<string> {
  if (kokoroTtsSupported() && (await probeLocalKokoro())) {
    try {
      return await fetchKokoroTtsUrl(text, voice, rate);
    } catch {
      /* fall through to the free Google voice */
    }
  }
  return googleSpeechUrl(text);
}

function trimSilence(data: Float32Array): Float32Array {
  let start = 0;
  let end = data.length - 1;
  while (start < end && Math.abs(data[start]!) < SILENCE) start++;
  while (end > start && Math.abs(data[end]!) < SILENCE) end--;
  const pad = Math.round(EDGE_SEC * SAMPLE_RATE);
  return data.subarray(Math.max(0, start - pad), Math.min(data.length, end + pad + 1));
}

/** Pauses inside a clip of at least this long are the gaps between letters. */
const MIN_GAP_SEC = 0.09;

function stretchPauses(data: Float32Array, pauseMs: number): Float32Array {
  const minGap = Math.round(MIN_GAP_SEC * SAMPLE_RATE);
  const target = Math.round((pauseMs / 1000) * SAMPLE_RATE);
  const pieces: Float32Array[] = [];
  let i = 0;
  while (i < data.length) {
    const quiet = Math.abs(data[i]!) < SILENCE;
    let j = i;
    while (j < data.length && (Math.abs(data[j]!) < SILENCE) === quiet) j++;
    const inner = i > 0 && j < data.length;
    pieces.push(quiet && inner && j - i >= minGap && j - i < target ? new Float32Array(target) : data.subarray(i, j));
    i = j;
  }
  const out = new Float32Array(pieces.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of pieces) {
    out.set(p, at);
    at += p.length;
  }
  return out;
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

const built = new Map<string, Promise<{ url: string; duration: number }>>();

/**
 * The whole dialogue as one audio file (so it can be sought): every piece made
 * by Kokoro (else the Google voice), its silent edges trimmed, joined with the
 * given pauses. Pieces are asked for all at once; the server makes them in order.
 */
export function buildDialogueAudio(
  segments: DialogueSegment[],
  rate: number,
): Promise<{ url: string; duration: number }> {
  const key = `${rate}|${segments.map((s) => `${s.voice}:${s.text}:${s.pauseAfterMs}:${s.letterPauseMs ?? 0}`).join("|")}`;
  const hit = built.get(key);
  if (hit) return hit;
  const job = (async () => {
    const ctx = new OfflineAudioContext(1, SAMPLE_RATE, SAMPLE_RATE);
    const decoded = await Promise.all(
      segments.map(async (s) => {
        const url = await clipUrl(s.text, s.voice, rate);
        const bytes = await (await fetch(url)).arrayBuffer();
        const audio = await ctx.decodeAudioData(bytes);
        const trimmed = trimSilence(audio.getChannelData(0));
        return s.letterPauseMs ? stretchPauses(trimmed, s.letterPauseMs) : trimmed;
      }),
    );
    const pauses = segments.map((s) => Math.round((s.pauseAfterMs / 1000) * SAMPLE_RATE));
    const total = decoded.reduce((n, d, i) => n + d.length + (i < decoded.length - 1 ? pauses[i]! : 0), 0);
    const out = new Float32Array(total);
    let at = 0;
    decoded.forEach((d, i) => {
      out.set(d, at);
      at += d.length + (i < decoded.length - 1 ? pauses[i]! : 0);
    });
    return { url: URL.createObjectURL(encodeWav(out)), duration: total / SAMPLE_RATE };
  })();
  job.catch(() => built.delete(key));
  built.set(key, job);
  return job;
}
