import { plainTextForSpeech, speechSynthesisSupported } from "@/lib/english-speech";
import {
  listBrowserEnglishVoices,
  resolveBrowserSpeechVoice,
} from "@/lib/tts-voice-preference";

export function articleBrowserSpeechSupported(): boolean {
  return speechSynthesisSupported();
}

function speakOne(
  text: string,
  voice: SpeechSynthesisVoice | null,
  rate: number,
  signal: { stopped: boolean },
): Promise<void> {
  return new Promise((resolve) => {
    if (!speechSynthesisSupported() || signal.stopped) {
      resolve();
      return;
    }
    const spoken = plainTextForSpeech(text);
    if (!spoken) {
      resolve();
      return;
    }
    const synth = window.speechSynthesis;
    const utterance = new SpeechSynthesisUtterance(spoken);
    utterance.lang = "en-US";
    utterance.rate = rate;
    if (voice) utterance.voice = voice;
    const done = () => resolve();
    utterance.onend = done;
    utterance.onerror = done;
    synth.speak(utterance);
  });
}

export type ArticleBrowserSpeechHandle = {
  pause: () => void;
  resume: () => void;
  stop: () => void;
};

/** Read sentences aloud with the browser — supports start index (seek) and stop. */
export function startArticleBrowserSpeech(
  sentences: string[],
  opts: {
    startIndex?: number;
    rate?: number;
    onSentenceIndex: (index: number) => void;
    onState: (state: "playing" | "paused" | "idle") => void;
  },
): ArticleBrowserSpeechHandle {
  const signal = { stopped: false };
  let paused = false;
  const rate = opts.rate ?? 1;
  const startAt = Math.max(
    0,
    Math.min(opts.startIndex ?? 0, Math.max(0, sentences.length - 1)),
  );

  const stop = () => {
    signal.stopped = true;
    paused = false;
    if (speechSynthesisSupported()) {
      window.speechSynthesis.cancel();
    }
    opts.onState("idle");
  };

  const pause = () => {
    if (signal.stopped || paused) return;
    paused = true;
    if (speechSynthesisSupported()) {
      window.speechSynthesis.cancel();
    }
    opts.onState("paused");
  };

  const resume = () => {
    if (signal.stopped || !paused) return;
    paused = false;
    opts.onState("playing");
  };

  void (async () => {
    if (!speechSynthesisSupported() || !sentences.length) {
      opts.onState("idle");
      return;
    }

    window.speechSynthesis.cancel();
    const voices = await listBrowserEnglishVoices();
    const voice = resolveBrowserSpeechVoice(voices);
    if (signal.stopped) return;

    await new Promise<void>((r) => window.setTimeout(r, 0));
    if (signal.stopped) return;

    opts.onState("playing");

    let i = startAt;
    while (i < sentences.length) {
      if (signal.stopped) break;
      while (paused && !signal.stopped) {
        await new Promise((r) => window.setTimeout(r, 80));
      }
      if (signal.stopped) break;

      opts.onSentenceIndex(i);
      await speakOne(sentences[i]!, voice, rate, signal);
      if (signal.stopped) break;
      if (!paused) i += 1;
    }

    if (!signal.stopped) {
      opts.onSentenceIndex(-1);
      opts.onState("idle");
    }
  })();

  return { pause, resume, stop };
}
