"use client";

import { useCallback, useEffect, useState } from "react";
import {
  readTtsVoicePrefs,
  TTS_VOICE_CHANGE_EVENT,
  writeTtsVoicePrefs,
  type TtsVoicePrefs,
} from "@/lib/tts-voice-preference";

export function useTtsVoicePreference() {
  const [prefs, setPrefs] = useState<TtsVoicePrefs>(() => readTtsVoicePrefs());

  useEffect(() => {
    const sync = () => setPrefs(readTtsVoicePrefs());
    window.addEventListener(TTS_VOICE_CHANGE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(TTS_VOICE_CHANGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const updatePrefs = useCallback((patch: Partial<TtsVoicePrefs>) => {
    setPrefs(writeTtsVoicePrefs(patch));
  }, []);

  return { prefs, updatePrefs };
}
