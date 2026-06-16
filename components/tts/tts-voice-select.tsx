"use client";

import { useCallback, useRef, useState } from "react";
import { useI18n } from "@/components/i18n-provider";
import { useTtsVoicePreference } from "@/hooks/use-tts-voice-preference";
import {
  listBrowserEnglishVoices,
  OPENAI_TTS_VOICE_OPTIONS,
  type TtsVoiceEngine,
} from "@/lib/tts-voice-preference";

type Props = {
  compact?: boolean;
  openAiAvailable?: boolean;
  /** Article listen: OpenAI voice only (no browser / auto engine). */
  openAiOnly?: boolean;
  className?: string;
};

export function TtsVoiceSelect({
  compact = false,
  openAiAvailable = true,
  openAiOnly = false,
  className = "",
}: Props) {
  const { t, locale } = useI18n();
  const isVi = locale === "vi";
  const { prefs, updatePrefs } = useTtsVoicePreference();
  const [browserVoices, setBrowserVoices] = useState<SpeechSynthesisVoice[]>([]);
  const browserVoicesLoadedRef = useRef(false);

  const selectClass = compact
    ? "max-w-[7.5rem] truncate rounded-lg border border-zinc-200/90 bg-white px-2 py-1.5 text-[11px] font-medium text-zinc-700 shadow-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200"
    : "max-w-[9rem] truncate rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-xs font-medium text-zinc-700 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200";

  const engineOptions: { id: TtsVoiceEngine; label: string }[] = openAiAvailable
    ? [
        { id: "auto", label: t("ttsVoiceEngineAuto") },
        { id: "openai", label: t("ttsVoiceEngineOpenAi") },
        { id: "browser", label: t("ttsVoiceEngineBrowser") },
      ]
    : [{ id: "browser", label: t("ttsVoiceEngineBrowser") }];

  const effectiveEngine: TtsVoiceEngine = openAiAvailable
    ? prefs.engine
    : "browser";

  const ensureBrowserVoices = useCallback(() => {
    if (browserVoicesLoadedRef.current) return;
    browserVoicesLoadedRef.current = true;
    void listBrowserEnglishVoices().then(setBrowserVoices);
  }, []);

  const showOpenAiVoice =
    openAiOnly ||
    (openAiAvailable && (effectiveEngine === "openai" || effectiveEngine === "auto"));

  return (
    <div className={`flex flex-wrap items-center justify-end gap-1.5 ${className}`}>
      {openAiAvailable && !openAiOnly ? (
        <label className="sr-only" htmlFor="tts-engine-select">
          {t("ttsVoiceEngineLabel")}
        </label>
      ) : null}
      {openAiAvailable && !openAiOnly ? (
        <select
          id="tts-engine-select"
          className={selectClass}
          value={effectiveEngine}
          onChange={(e) =>
            updatePrefs({ engine: e.target.value as TtsVoiceEngine })
          }
          aria-label={t("ttsVoiceEngineLabel")}
        >
          {engineOptions.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      ) : null}

      {showOpenAiVoice ? (
        <>
          <label className="sr-only" htmlFor="tts-openai-voice-select">
            {t("ttsVoiceOpenAiLabel")}
          </label>
          <select
            id="tts-openai-voice-select"
            className={selectClass}
            value={prefs.openaiVoice}
            onChange={(e) => updatePrefs({ openaiVoice: e.target.value as typeof prefs.openaiVoice })}
            aria-label={t("ttsVoiceOpenAiLabel")}
          >
            {OPENAI_TTS_VOICE_OPTIONS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </>
      ) : (
        <>
          <label className="sr-only" htmlFor="tts-browser-voice-select">
            {t("ttsVoiceBrowserLabel")}
          </label>
          <select
            id="tts-browser-voice-select"
            className={selectClass}
            value={prefs.browserVoiceUri}
            onFocus={ensureBrowserVoices}
            onChange={(e) => updatePrefs({ browserVoiceUri: e.target.value })}
            aria-label={t("ttsVoiceBrowserLabel")}
          >
            <option value="">
              {isVi ? "Giọng mặc định" : "System default"}
            </option>
            {browserVoices.map((v) => (
              <option key={v.voiceURI} value={v.voiceURI}>
                {v.name}
              </option>
            ))}
          </select>
        </>
      )}
    </div>
  );
}
