"use client";

import { useCallback, useRef, useState } from "react";
import { useI18n } from "@/components/i18n-provider";
import { useTtsVoicePreference } from "@/hooks/use-tts-voice-preference";
import {
  listBrowserEnglishVoices,
  AZURE_TTS_VOICE_OPTIONS,
  KOKORO_TTS_VOICE_OPTIONS,
  type KokoroTtsVoiceId,
  OPENAI_TTS_VOICE_OPTIONS,
  type AzureTtsVoiceId,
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

  const engineOptions: { id: TtsVoiceEngine; label: string }[] = [
    { id: "kokoro", label: "Kokoro (AI, free)" },
    { id: "azure", label: t("ttsVoiceEngineAzure") },
    { id: "google", label: t("ttsVoiceEngineGoogle") },
    ...(openAiAvailable
      ? [
          { id: "auto" as const, label: t("ttsVoiceEngineAuto") },
          { id: "openai" as const, label: t("ttsVoiceEngineOpenAi") },
        ]
      : []),
    { id: "browser", label: t("ttsVoiceEngineBrowser") },
  ];

  const effectiveEngine: TtsVoiceEngine =
    prefs.engine === "openai" && !openAiAvailable ? "google" : prefs.engine;

  const ensureBrowserVoices = useCallback(() => {
    if (browserVoicesLoadedRef.current) return;
    browserVoicesLoadedRef.current = true;
    void listBrowserEnglishVoices().then(setBrowserVoices);
  }, []);

  const showOpenAiVoice =
    openAiOnly ||
    (openAiAvailable &&
      (effectiveEngine === "openai" || effectiveEngine === "auto"));

  const showAzureVoice = effectiveEngine === "azure";
  const showKokoroVoice = effectiveEngine === "kokoro";
  const showGoogleHint = effectiveEngine === "google" || effectiveEngine === "auto";

  return (
    <div className={`flex flex-wrap items-center justify-end gap-1.5 ${className}`}>
      {!openAiOnly ? (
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

      {showAzureVoice && !openAiOnly ? (
        <>
          <label className="sr-only" htmlFor="tts-azure-voice-select">
            Azure voice
          </label>
          <select
            id="tts-azure-voice-select"
            className={selectClass}
            value={prefs.azureVoice}
            onChange={(e) =>
              updatePrefs({ azureVoice: e.target.value as AzureTtsVoiceId })
            }
            aria-label="Azure voice"
          >
            {AZURE_TTS_VOICE_OPTIONS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </>
      ) : null}

      {showKokoroVoice && !openAiOnly ? (
        <>
          <label className="sr-only" htmlFor="tts-kokoro-voice-select">
            Kokoro voice
          </label>
          <select
            id="tts-kokoro-voice-select"
            className={selectClass}
            value={prefs.kokoroVoice}
            onChange={(e) => updatePrefs({ kokoroVoice: e.target.value as KokoroTtsVoiceId })}
            aria-label="Kokoro voice"
            title="Runs in your browser. First use downloads the voice model (~90 MB) once."
          >
            {KOKORO_TTS_VOICE_OPTIONS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </>
      ) : null}

      {showGoogleHint && !openAiOnly ? (
        <span className="max-w-[8rem] truncate text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
          {t("ttsVoiceGoogleHint")}
        </span>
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
      ) : effectiveEngine === "browser" ? (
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
      ) : null}
    </div>
  );
}
