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

export type TtsVoiceEngine = "auto" | "openai" | "browser";

export type TtsVoicePrefs = {
  engine: TtsVoiceEngine;
  openaiVoice: OpenAiTtsVoiceId;
  /** speechSynthesis voiceURI */
  browserVoiceUri: string;
};

const STORAGE_KEY = "ken_tts_voice_prefs_v1";
export const TTS_VOICE_CHANGE_EVENT = "ken-tts-voice-change";

const DEFAULT_PREFS: TtsVoicePrefs = {
  engine: "openai",
  openaiVoice: OPENAI_TTS_VOICE as OpenAiTtsVoiceId,
  browserVoiceUri: "",
};

export function isValidOpenAiTtsVoice(v: string): v is OpenAiTtsVoiceId {
  return (OPENAI_TTS_VOICE_IDS as readonly string[]).includes(v);
}

export function readTtsVoicePrefs(): TtsVoicePrefs {
  if (typeof window === "undefined") return { ...DEFAULT_PREFS };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const o = JSON.parse(raw) as Partial<TtsVoicePrefs>;
    return {
      engine:
        o.engine === "openai" || o.engine === "browser" || o.engine === "auto"
          ? o.engine
          : DEFAULT_PREFS.engine,
      openaiVoice:
        o.openaiVoice && isValidOpenAiTtsVoice(o.openaiVoice)
          ? o.openaiVoice
          : DEFAULT_PREFS.openaiVoice,
      browserVoiceUri:
        typeof o.browserVoiceUri === "string" ? o.browserVoiceUri : "",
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
): "openai" | "browser" | "off" {
  const browser = speechSynthesisSupported();
  if (!openAiAvailable && !browser) return "off";
  if (engine === "browser") return browser ? "browser" : "off";
  if (engine === "openai") {
    return openAiAvailable ? "openai" : browser ? "browser" : "off";
  }
  return openAiAvailable ? "openai" : browser ? "browser" : "off";
}
