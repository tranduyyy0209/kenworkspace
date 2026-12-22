/**
 * Speak English with the Kokoro voice (same as the article reader), used by every
 * "listen" button in the app. Callers fall back to browser speech when it fails.
 */
import { fetchKokoroTtsUrl, kokoroTtsSupported, warmKokoroTts } from "@/lib/kokoro-tts-client";
import { readTtsVoicePrefs } from "@/lib/tts-voice-preference";

let active: { audio: HTMLAudioElement; finish: (ok: boolean) => void } | null = null;
let generation = 0;

export { kokoroTtsSupported, warmKokoroTts };

export function stopKokoroSpeech(): void {
  generation += 1;
  const cur = active;
  active = null;
  if (cur) {
    cur.audio.pause();
    cur.finish(true);
  }
}

/**
 * Speak `text` and resolve when it ends. Resolves false when Kokoro could not
 * produce audio (caller should fall back), true when it played or was stopped.
 */
export async function speakKokoro(
  text: string,
  opts: { rate?: number; timeoutMs?: number; voice?: string; speed?: number } = {},
): Promise<boolean> {
  const spoken = text.trim();
  if (!spoken || !kokoroTtsSupported()) return false;
  stopKokoroSpeech();
  const myGen = generation;

  let url: string;
  try {
    url = await fetchKokoroTtsUrl(spoken, opts.voice ?? readTtsVoicePrefs().kokoroVoice, opts.speed ?? 1);
  } catch {
    return false;
  }
  if (myGen !== generation) return true; // stopped while generating

  return new Promise<boolean>((resolve) => {
    const audio = new Audio(url);
    audio.playbackRate = Math.min(Math.max(opts.rate ?? 1, 0.5), 2);
    let done = false;
    const timer = window.setTimeout(() => finish(true), opts.timeoutMs ?? 120_000);
    function finish(ok: boolean) {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      if (active?.audio === audio) active = null;
      resolve(ok);
    }
    active = { audio, finish };
    audio.onended = () => finish(true);
    audio.onerror = () => finish(false);
    void audio.play().catch(() => finish(false));
  });
}
