"use client";

import { useCallback, useId, useState } from "react";
import { useI18n } from "@/components/i18n-provider";
import { useTtsVoicePreference } from "@/hooks/use-tts-voice-preference";
import {
  clampPlaybackRate,
  formatPlaybackRateLabel,
  isPresetPlaybackRate,
  TTS_PLAYBACK_RATE_MAX,
  TTS_PLAYBACK_RATE_MIN,
  TTS_PLAYBACK_RATE_PRESETS,
  TTS_PLAYBACK_RATE_STEP,
} from "@/lib/tts-voice-preference";

type Props = {
  compact?: boolean;
  className?: string;
};

export function ArticleListenSpeedSelect({ compact = false, className = "" }: Props) {
  const { t } = useI18n();
  const { prefs, updatePrefs } = useTtsVoicePreference();
  const selectId = useId();
  const customId = useId();
  const rate = clampPlaybackRate(prefs.playbackRate);
  const [customMode, setCustomMode] = useState(!isPresetPlaybackRate(rate));
  const [customDraft, setCustomDraft] = useState(String(rate));

  const selectClass = compact
    ? "max-w-[5.5rem] truncate rounded-lg border border-zinc-200/90 bg-white px-2 py-1.5 text-[11px] font-medium text-zinc-700 shadow-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200"
    : "max-w-[6.5rem] truncate rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-xs font-medium text-zinc-700 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200";

  const inputClass = compact
    ? "w-[3.25rem] rounded-lg border border-zinc-200/90 bg-white px-1.5 py-1.5 text-[11px] font-medium tabular-nums text-zinc-700 shadow-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200"
    : "w-14 rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-xs font-medium tabular-nums text-zinc-700 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200";

  const applyRate = useCallback(
    (next: number) => {
      const clamped = clampPlaybackRate(next);
      updatePrefs({ playbackRate: clamped });
      setCustomDraft(String(clamped));
    },
    [updatePrefs],
  );

  const selectValue = customMode ? "custom" : String(rate);

  return (
    <div className={`flex items-center gap-1 ${className}`}>
      <label className="sr-only" htmlFor={selectId}>
        {t("articleListenSpeedLabel")}
      </label>
      <select
        id={selectId}
        className={selectClass}
        value={selectValue}
        aria-label={t("articleListenSpeedLabel")}
        onChange={(e) => {
          const v = e.target.value;
          if (v === "custom") {
            setCustomMode(true);
            return;
          }
          setCustomMode(false);
          applyRate(Number(v));
        }}
      >
        {TTS_PLAYBACK_RATE_PRESETS.map((r) => (
          <option key={r} value={String(r)}>
            {formatPlaybackRateLabel(r)}
          </option>
        ))}
        <option value="custom">{t("articleListenSpeedCustom")}</option>
      </select>

      {customMode ? (
        <>
          <label className="sr-only" htmlFor={customId}>
            {t("articleListenSpeedCustomValue")}
          </label>
          <input
            id={customId}
            type="number"
            min={TTS_PLAYBACK_RATE_MIN}
            max={TTS_PLAYBACK_RATE_MAX}
            step={TTS_PLAYBACK_RATE_STEP}
            value={customDraft}
            className={inputClass}
            aria-label={t("articleListenSpeedCustomValue")}
            onChange={(e) => setCustomDraft(e.target.value)}
            onBlur={() => {
              const parsed = Number(customDraft);
              if (!Number.isFinite(parsed)) {
                setCustomDraft(String(rate));
                return;
              }
              applyRate(parsed);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.currentTarget.blur();
              }
            }}
          />
        </>
      ) : null}
    </div>
  );
}
