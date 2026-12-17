/**
 * Kokoro TTS (open model, 82M params) running entirely in the browser: free,
 * no API key, no server. The model is downloaded once from Hugging Face and
 * cached by the browser (~330 MB fp32 on WebGPU, ~90 MB q8 on CPU). Synthesis runs in a Web Worker so
 * the page stays responsive; sentences are generated one at a time.
 */

const KOKORO_JS_URL = "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm";
const MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";

const WORKER_SOURCE = `
import { KokoroTTS } from "${KOKORO_JS_URL}";
let ttsPromise = null;
async function load() {
  // WebGPU (graphics card) is several times faster than real time; plain
  // WASM on the CPU is often slower than speech, which leaves gaps.
  let gpu = false;
  try { gpu = !!(self.navigator.gpu && (await self.navigator.gpu.requestAdapter())); } catch {}
  if (gpu) {
    try {
      return await KokoroTTS.from_pretrained("${MODEL_ID}", { dtype: "fp32", device: "webgpu" });
    } catch (e) {
      console.warn("[kokoro] WebGPU failed, using CPU", e);
    }
  }
  return KokoroTTS.from_pretrained("${MODEL_ID}", { dtype: "q8", device: "wasm" });
}
// Kokoro pads each clip with silence; back to back, sentences then sound
// like they stall. Keep a short natural pause instead.
function trimSilence(audio) {
  const data = audio.audio, sr = audio.sampling_rate;
  if (!data || !data.length) return audio;
  const threshold = 0.01;
  let start = 0, end = data.length - 1;
  while (start < end && Math.abs(data[start]) < threshold) start++;
  while (end > start && Math.abs(data[end]) < threshold) end--;
  start = Math.max(0, start - Math.round(sr * 0.04));
  end = Math.min(data.length, end + Math.round(sr * 0.18));
  if (start === 0 && end >= data.length) return audio;
  try { return new audio.constructor(data.slice(start, end), sr); } catch { return audio; }
}
function getTts() {
  if (!ttsPromise) ttsPromise = load().catch((e) => { ttsPromise = null; throw e; });
  return ttsPromise;
}
self.onmessage = async (e) => {
  const { id, text, voice, warm } = e.data;
  if (warm) { getTts().catch(() => {}); return; }
  try {
    const tts = await getTts();
    const audio = await tts.generate(text, { voice });
    self.postMessage({ id, blob: trimSilence(audio).toBlob() });
  } catch (err) {
    self.postMessage({ id, error: String((err && err.message) || err) });
  }
};
`;

type Pending = { resolve: (url: string) => void; reject: (e: Error) => void; key: string };

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, Pending>();
/** text+voice → object URL (finished) */
const urlCache = new Map<string, string>();
/** text+voice → in-flight promise, so a prefetch and a play share one job */
const inFlight = new Map<string, Promise<string>>();

function getWorker(): Worker {
  if (worker) return worker;
  const blobUrl = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: "text/javascript" }));
  worker = new Worker(blobUrl, { type: "module" });
  worker.onmessage = (e: MessageEvent<{ id: number; blob?: Blob; error?: string }>) => {
    const job = pending.get(e.data.id);
    if (!job) return;
    pending.delete(e.data.id);
    inFlight.delete(job.key);
    if (e.data.blob) {
      const url = URL.createObjectURL(e.data.blob);
      urlCache.set(job.key, url);
      job.resolve(url);
    } else {
      job.reject(new Error(e.data.error || "kokoro_failed"));
    }
  };
  worker.onerror = (e) => {
    // Script failed to load (offline / CDN blocked): fail every waiting job.
    for (const [id, job] of pending) {
      pending.delete(id);
      inFlight.delete(job.key);
      job.reject(new Error(e.message || "kokoro_worker_error"));
    }
    worker?.terminate();
    worker = null;
  };
  return worker;
}

/** WAV object URL for one sentence. */
export function fetchKokoroTtsUrl(text: string, voice: string): Promise<string> {
  const key = `${voice}:${text}`;
  const hit = urlCache.get(key);
  if (hit) return Promise.resolve(hit);
  const running = inFlight.get(key);
  if (running) return running;
  const p = new Promise<string>((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject, key });
    getWorker().postMessage({ id, text, voice });
  });
  inFlight.set(key, p);
  return p;
}

/** Start loading the model early (e.g. when Kokoro is the chosen voice). */
export function warmKokoroTts(): void {
  if (!kokoroTtsSupported()) return;
  getWorker().postMessage({ warm: true });
}

export function kokoroTtsCached(text: string, voice: string): boolean {
  return urlCache.has(`${voice}:${text}`);
}

/**
 * Phones and tablets: the model plus the WASM runtime need several hundred MB,
 * and iOS Safari kills the tab for it ("A problem repeatedly occurred").
 */
export function kokoroTtsDeviceTooSmall(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  if (/iPhone|iPad|iPod|Android|Mobile/i.test(ua)) return true;
  // iPadOS reports itself as a Mac; touch points give it away.
  if (/Macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1) return true;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return typeof mem === "number" && mem > 0 && mem <= 4;
}

export function kokoroTtsSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof Worker !== "undefined" &&
    typeof Audio !== "undefined" &&
    !kokoroTtsDeviceTooSmall()
  );
}
