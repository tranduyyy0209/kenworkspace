"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { playBeep } from "@/lib/beep";
import {
  getSpeechRecognitionCtor,
  isBrowserSpeechRecognitionSupported,
  type BrowserSpeechRecognition,
  type BrowserSpeechRecognitionErrorEvent,
  type BrowserSpeechRecognitionEvent,
} from "@/lib/browser-speech-recognition";

type Options = {
  lang?: string;
  disabled?: boolean;
  /** Called with each finalized speech chunk (space-separated if multiple). */
  onAppendFinal: (chunk: string) => void;
};

export function useBrowserSpeechInput({
  lang = "en-US",
  disabled = false,
  onAppendFinal,
}: Options) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const listeningIntendedRef = useRef(false);
  const onAppendFinalRef = useRef(onAppendFinal);
  useEffect(() => {
    onAppendFinalRef.current = onAppendFinal;
  }, [onAppendFinal]);

  const supported = isBrowserSpeechRecognitionSupported();

  const stop = useCallback(
    ({ withEndBeep = false }: { withEndBeep?: boolean } = {}) => {
      listeningIntendedRef.current = false;
      const recognition = recognitionRef.current;
      recognitionRef.current = null;
      if (recognition) {
        try {
          recognition.onresult = null;
          recognition.onerror = null;
          recognition.onend = null;
          recognition.stop();
        } catch {
          /* ignore */
        }
      }
      setListening(false);
      setInterim("");
      if (withEndBeep) void playBeep(660, 90, 0.02);
    },
    [],
  );

  const start = useCallback(async () => {
    if (disabled || !supported) return false;
    if (typeof window !== "undefined" && !window.isSecureContext) return false;

    const SpeechRecognitionCtor = getSpeechRecognitionCtor();
    if (!SpeechRecognitionCtor) return false;

    setInterim("");
    try {
      await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return false;
    }

    const recognition = new SpeechRecognitionCtor();
    recognitionRef.current = recognition;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = lang;

    recognition.onresult = (event: BrowserSpeechRecognitionEvent) => {
      let finalInThisEvent = "";
      let interimText = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result[0]?.transcript?.trim();
        if (!transcript) continue;
        if (result.isFinal) {
          finalInThisEvent += (finalInThisEvent ? " " : "") + transcript;
        } else {
          interimText += (interimText ? " " : "") + transcript;
        }
      }
      setInterim(interimText);
      if (finalInThisEvent) {
        onAppendFinalRef.current(finalInThisEvent);
      }
    };

    recognition.onerror = (event: BrowserSpeechRecognitionErrorEvent) => {
      if (event.error === "aborted") return;
      stop();
    };

    recognition.onend = () => {
      if (
        listeningIntendedRef.current &&
        recognitionRef.current === recognition
      ) {
        try {
          recognition.start();
        } catch {
          recognitionRef.current = null;
          setListening(false);
          setInterim("");
          void playBeep(660, 90, 0.02);
        }
      } else {
        recognitionRef.current = null;
        setListening(false);
        setInterim("");
        void playBeep(660, 90, 0.02);
      }
    };

    try {
      listeningIntendedRef.current = true;
      void playBeep(880, 90, 0.02);
      setListening(true);
      recognition.start();
      return true;
    } catch {
      recognitionRef.current = null;
      setListening(false);
      return false;
    }
  }, [disabled, lang, stop, supported]);

  const toggle = useCallback(() => {
    if (listening) {
      stop({ withEndBeep: true });
      return;
    }
    void start();
  }, [listening, start, stop]);

  /** Textarea display while listening (base + live interim). */
  const withInterim = useCallback(
    (base: string) => {
      if (!listening || !interim.trim()) return base;
      const trimmed = base.trim();
      return trimmed ? `${trimmed} ${interim}` : interim;
    },
    [interim, listening],
  );

  useEffect(() => {
    return () => stop();
  }, [stop]);

  useEffect(() => {
    if (disabled && listening) stop();
  }, [disabled, listening, stop]);

  return {
    supported,
    listening,
    interim,
    toggle,
    stop,
    withInterim,
    clearInterim: () => setInterim(""),
  };
}
