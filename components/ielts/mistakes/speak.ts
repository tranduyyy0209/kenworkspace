"use client";

import { speakKokoro, stopKokoroSpeech } from "@/lib/kokoro-speak";
import { readTtsVoicePrefs } from "@/lib/tts-voice-preference";

// Chrome loads its voice list late; asking once early has it ready for the first line.
if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.getVoices();

/**
 * The clearest British browser voice on this device: an Enhanced / Premium
 * system voice first (macOS Daniel, Serena, Kate…), then any en-GB voice.
 */
function bestBrowserVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices().filter((v) => /^en[-_]GB/i.test(v.lang));
  if (!voices.length) return null;
  const score = (v: SpeechSynthesisVoice) =>
    (/premium/i.test(v.name) ? 40 : 0) +
    (/enhanced/i.test(v.name) ? 30 : 0) +
    (/daniel|serena|kate|stephanie|arthur|martha|oliver/i.test(v.name) ? 20 : 0) +
    (v.localService ? 5 : 0) -
    (/google/i.test(v.name) ? 10 : 0);
  return [...voices].sort((a, b) => score(b) - score(a))[0] ?? null;
}

/** Accents of the free Google voice, each a different speaker ("en" is American). */
export type GoogleAccent = "en" | "en-GB" | "en-AU";

/** Google voice clips already fetched: accent and text → object URL. */
const googleCache = new Map<string, Promise<string>>();
let googleAudio: HTMLAudioElement | null = null;

/** The free Google voice for `text`, as an object URL (cached). */
export function googleSpeechUrl(text: string, accent: GoogleAccent = "en"): Promise<string> {
  const key = `${accent}|${text}`;
  let hit = googleCache.get(key);
  if (!hit) {
    hit = fetch(`/api/google-tts?lang=${accent}&text=${encodeURIComponent(text)}`)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((b) => URL.createObjectURL(b));
    hit.catch(() => googleCache.delete(key));
    googleCache.set(key, hit);
  }
  return hit;
}

/** The free Google voice (/api/google-tts), as the article reader uses; false when it fails. */
async function speakGoogle(text: string, rate: number): Promise<boolean> {
  if (text.length > 200) return false;
  let url: string;
  try {
    url = await googleSpeechUrl(text);
  } catch {
    return false;
  }
  return new Promise<boolean>((resolve) => {
    const audio = new Audio(url);
    googleAudio = audio;
    audio.playbackRate = rate;
    const done = (ok: boolean) => {
      if (googleAudio === audio) googleAudio = null;
      resolve(ok);
    };
    audio.onended = () => done(true);
    audio.onpause = () => done(true);
    audio.onerror = () => done(false);
    void audio.play().catch(() => done(false));
  });
}

/** Browser speech that resolves when the line has been read (last resort). */
function speakBrowser(text: string, rate: number): Promise<void> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return Promise.resolve();
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-GB";
    const voice = bestBrowserVoice();
    if (voice) u.voice = voice;
    u.rate = rate;
    const timer = window.setTimeout(resolve, 15_000);
    u.onend = u.onerror = () => {
      window.clearTimeout(timer);
      resolve();
    };
    window.speechSynthesis.speak(u);
  });
}

/** Kokoro (the Mac server), else the free Google voice, else the browser's own voice. */
async function speakOne(text: string, rate: number): Promise<void> {
  // Kokoro reads slower itself (speed); the clip then plays at normal rate.
  if (await speakKokoro(text, { speed: rate, rate: 1 }).catch(() => false)) return;
  if (await speakGoogle(text, rate)) return;
  await speakBrowser(text, rate);
}

/** Stop whatever is being read. */
export function stopSpeaking(): void {
  stopKokoroSpeech();
  googleAudio?.pause();
  googleAudio = null;
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
}

/** Read English aloud with the app's Kokoro voice; fall back to the browser voice. */
export async function speakEnglish(text: string, rate = 1): Promise<void> {
  const spoken = text.trim();
  if (!spoken) return;
  stopSpeaking();
  await speakOne(spoken, rate);
}

/** The reader's Kokoro voice, and a different one for the other speaker. */
export function dialogueVoices(): { main: string; other: string } {
  const main = readTtsVoicePrefs().kokoroVoice;
  return { main, other: /^[ab]f_/.test(main) ? "am_michael" : "af_heart" };
}
