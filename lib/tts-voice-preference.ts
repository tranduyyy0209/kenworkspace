import { OPENAI_TTS_VOICE } from "@/lib/openai-tts-config";
import { speechSynthesisSupported } from "@/lib/english-speech";

/** OpenAI TTS voices — shared across article listen, examiner, vocab, calls. */
export const OPENAI_TTS_VOICE_OPTIONS = [
  { id: "shimmer", label: "Shimmer (F)" },
  { id: "nova", label: "Nova (F)" },
  { id: "alloy", label: "Alloy (N)" },
  { id: "echo", label: "Echo (M)" },
  { id: "fable", label: "Fable (M)" },
  { id: "onyx", label: "Onyx (M)" },
] as const;

export type OpenAiTtsVoiceId = (typeof OPENAI_TTS_VOICE_OPTIONS)[number]["id"];

export const OPENAI_TTS_VOICE_IDS = OPENAI_TTS_VOICE_OPTIONS.map(
  (v) => v.id,
) as OpenAiTtsVoiceId[];

export const AZURE_TTS_VOICE_OPTIONS = [
  { id: "en-US-JennyNeural", label: "Jenny (F)" },
  { id: "en-US-AriaNeural", label: "Aria (F)" },
  { id: "en-US-GuyNeural", label: "Guy (M)" },
  { id: "en-US-ChristopherNeural", label: "Christopher (M)" },
] as const;

export type AzureTtsVoiceId = (typeof AZURE_TTS_VOICE_OPTIONS)[number]["id"];
export const AZURE_TTS_VOICE_IDS = AZURE_TTS_VOICE_OPTIONS.map(
  (v) => v.id,
) as AzureTtsVoiceId[];

/** Kokoro (in-browser, free) English voices; a = US, b = UK; f/m = female/male. */
export const KOKORO_TTS_VOICE_OPTIONS = [
  { id: "af_heart", label: "Heart (F, US)" },
  { id: "af_bella", label: "Bella (F, US)" },
  { id: "am_michael", label: "Michael (M, US)" },
  { id: "am_fenrir", label: "Fenrir (M, US)" },
  { id: "bf_emma", label: "Emma (F, UK)" },
  { id: "bm_george", label: "George (M, UK)" },
] as const;

export type KokoroTtsVoiceId = (typeof KOKORO_TTS_VOICE_OPTIONS)[number]["id"];
export const KOKORO_TTS_VOICE_IDS = KOKORO_TTS_VOICE_OPTIONS.map((v) => v.id) as KokoroTtsVoiceId[];

export type TtsVoiceEngine = "auto" | "google" | "openai" | "browser" | "azure" | "kokoro";

/** Article listen / browser TTS playback rate (0.5–2). */
export const TTS_PLAYBACK_RATE_MIN = 0.5;
export const TTS_PLAYBACK_RATE_MAX = 2;
export const TTS_PLAYBACK_RATE_STEP = 0.05;

export const TTS_PLAYBACK_RATE_PRESETS = [
  0.75, 0.85, 1, 1.1, 1.25, 1.5, 1.75, 2,
] as const;

export type TtsVoicePrefs = {
  engine: TtsVoiceEngine;
  openaiVoice: OpenAiTtsVoiceId;
  azureVoice: AzureTtsVoiceId;
  kokoroVoice: KokoroTtsVoiceId;
  /** speechSynthesis voiceURI */
  browserVoiceUri: string;
  playbackRate: number;
};

const STORAGE_KEY = "ken_tts_voice_prefs_v2";
export const TTS_VOICE_CHANGE_EVENT = "ken-tts-voice-change";

const DEFAULT_PREFS: TtsVoicePrefs = {
  engine: "kokoro",
  openaiVoice: OPENAI_TTS_VOICE as OpenAiTtsVoiceId,
  azureVoice: "en-US-JennyNeural",
  kokoroVoice: "af_heart",
  browserVoiceUri: "",
  playbackRate: 1,
};

export function clampPlaybackRate(rate: number): number {
  if (!Number.isFinite(rate)) return 1;
  const step = TTS_PLAYBACK_RATE_STEP;
  const clamped = Math.min(TTS_PLAYBACK_RATE_MAX, Math.max(TTS_PLAYBACK_RATE_MIN, rate));
  return Math.round(clamped / step) * step;
}

export function formatPlaybackRateLabel(rate: number): string {
  const r = clampPlaybackRate(rate);
  const text = Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/\.?0+$/, "");
  return `${text}×`;
}

export function isPresetPlaybackRate(rate: number): boolean {
  const r = clampPlaybackRate(rate);
  return TTS_PLAYBACK_RATE_PRESETS.some((p) => Math.abs(p - r) < 0.001);
}

export function isValidOpenAiTtsVoice(v: string): v is OpenAiTtsVoiceId {
  return (OPENAI_TTS_VOICE_IDS as readonly string[]).includes(v);
}

const RATE_RESET_KEY = "ken-tts-rate-reset-2026-12-19";

export function readTtsVoicePrefs(): TtsVoicePrefs {
  if (typeof window === "undefined") return { ...DEFAULT_PREFS };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const o = JSON.parse(raw) as Partial<TtsVoicePrefs>;
    // 2026-12-19: the user asked for 1.0 as the speed; reset a saved speed once
    // (later picks are remembered again).
    if (!localStorage.getItem(RATE_RESET_KEY)) {
      localStorage.setItem(RATE_RESET_KEY, "1");
      if (typeof o.playbackRate === "number" && o.playbackRate !== 1) {
        o.playbackRate = 1;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(o));
      }
    }
    return {
      engine:
        o.engine === "openai" ||
        o.engine === "browser" ||
        o.engine === "google" ||
        o.engine === "auto" ||
        o.engine === "azure" ||
        o.engine === "kokoro"
          ? o.engine
          : DEFAULT_PREFS.engine,
      openaiVoice:
        o.openaiVoice && isValidOpenAiTtsVoice(o.openaiVoice)
          ? o.openaiVoice
          : DEFAULT_PREFS.openaiVoice,
      azureVoice:
        o.azureVoice && (AZURE_TTS_VOICE_IDS as readonly string[]).includes(o.azureVoice)
          ? (o.azureVoice as AzureTtsVoiceId)
          : DEFAULT_PREFS.azureVoice,
      kokoroVoice:
        o.kokoroVoice && (KOKORO_TTS_VOICE_IDS as readonly string[]).includes(o.kokoroVoice)
          ? (o.kokoroVoice as KokoroTtsVoiceId)
          : DEFAULT_PREFS.kokoroVoice,
      browserVoiceUri:
        typeof o.browserVoiceUri === "string" ? o.browserVoiceUri : "",
      playbackRate: clampPlaybackRate(
        typeof o.playbackRate === "number" ? o.playbackRate : DEFAULT_PREFS.playbackRate,
      ),
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function writeTtsVoicePrefs(patch: Partial<TtsVoicePrefs>): TtsVoicePrefs {
  const next = { ...readTtsVoicePrefs(), ...patch };
  if (typeof window !== "undefined") {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(TTS_VOICE_CHANGE_EVENT, { detail: next }));
  }
  return next;
}

export async function listBrowserEnglishVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!speechSynthesisSupported()) return [];
  const synth = window.speechSynthesis;
  const existing = synth.getVoices();
  if (existing.length > 0) {
    return filterEnglishVoices(existing);
  }
  return new Promise((resolve) => {
    const onVoices = () => {
      synth.removeEventListener("voiceschanged", onVoices);
      resolve(filterEnglishVoices(synth.getVoices()));
    };
    synth.addEventListener("voiceschanged", onVoices);
    window.setTimeout(() => {
      synth.removeEventListener("voiceschanged", onVoices);
      resolve(filterEnglishVoices(synth.getVoices()));
    }, 400);
  });
}

function filterEnglishVoices(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice[] {
  return voices
    .filter((v) => v.lang.toLowerCase().startsWith("en"))
    .filter((v) => !isNoveltyBrowserVoice(v.name))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** macOS ships joke voices — hide from picker for article listen. */
function isNoveltyBrowserVoice(name: string): boolean {
  return /^(Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Deranged|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Fred|Junior|Kathy|Princess|Ralph)$/i.test(
    name.trim(),
  );
}

export function resolveBrowserSpeechVoice(
  voices?: SpeechSynthesisVoice[],
): SpeechSynthesisVoice | null {
  if (!speechSynthesisSupported()) return null;
  const all = voices ?? window.speechSynthesis.getVoices();
  const english = filterEnglishVoices(all);
  if (!english.length) return null;

  const pref = readTtsVoicePrefs().browserVoiceUri;
  if (pref) {
    const hit = english.find((v) => v.voiceURI === pref);
    if (hit) return hit;
  }

  return (
    english.find((v) => v.lang.startsWith("en-US") && v.name.includes("Google")) ??
    english.find((v) => v.lang.startsWith("en-US") && !v.localService) ??
    english.find((v) => v.lang.startsWith("en-US")) ??
    english[0] ??
    null
  );
}

export function preferredOpenAiTtsVoice(): OpenAiTtsVoiceId {
  return readTtsVoicePrefs().openaiVoice;
}

/** Realtime API session voice (same IDs as TTS). */
export function preferredRealtimeVoice(): OpenAiTtsVoiceId {
  return preferredOpenAiTtsVoice();
}

export function resolveTtsEngineForPlayback(
  openAiAvailable: boolean,
  engine: TtsVoiceEngine = readTtsVoicePrefs().engine,
): "openai" | "google" | "browser" | "azure" | "kokoro" | "off" {
  const browser = speechSynthesisSupported();
  if (engine === "azure") return "azure";
  // Kokoro: the reader falls back to the free Google voice per sentence on phones
  // and while the model is still loading (see article-listen-player).
  if (engine === "kokoro") return "kokoro";
  if (engine === "google") return "google";
  if (engine === "browser") return browser ? "browser" : "google";
  if (engine === "openai") {
    return openAiAvailable ? "openai" : "google";
  }
  // auto: Google Translate voice (free, natural) → browser → OpenAI
  return "google";
}
