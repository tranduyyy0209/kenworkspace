"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Volume2 } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import {
  articleTtsAvailable,
  fetchArticleTtsAudioUrl,
} from "@/lib/article-tts-client";
import {
  buildVocabAiSpeakScript,
  type VocabAiTutorWord,
} from "@/lib/vocab-ai-tutor-context";

type Props = {
  cacheKey: string;
  word: VocabAiTutorWord;
  onFinished: () => void;
};

export function VocabAiSpeakPlayer({ cacheKey, word, onFinished }: Props) {
  const { t } = useI18n();
  const speechText = useMemo(() => buildVocabAiSpeakScript(word), [word]);
  const audioRef = useRef<HTMLAudioElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const finishedRef = useRef(false);

  const [available, setAvailable] = useState<boolean | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void articleTtsAvailable().then(setAvailable);
  }, []);

  const markFinished = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setDone(true);
    setPlaying(false);
    onFinished();
  }, [onFinished]);

  const loadAndPlay = useCallback(async () => {
    if (!speechText.trim() || !available) return;
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    finishedRef.current = false;
    setLoading(true);
    setError(null);
    setDone(false);
    setPlaying(false);
    setAudioUrl(null);
    try {
      const url = await fetchArticleTtsAudioUrl(
        `${cacheKey}:${speechText}`,
        speechText,
        undefined,
        ac.signal,
      );
      if (ac.signal.aborted) return;
      setAudioUrl(url);
      requestAnimationFrame(() => {
        const el = audioRef.current;
        if (!el) return;
        void el.play().catch(() => {
          setError(t("vocabAiTutorSpeakPlayBlocked"));
        });
      });
    } catch (err) {
      if (ac.signal.aborted) return;
      setError(
        err instanceof Error ? err.message : t("articleListenUnavailable"),
      );
    } finally {
      if (!ac.signal.aborted) setLoading(false);
    }
  }, [available, cacheKey, speechText, t]);

  useEffect(() => {
    if (!available || !speechText.trim()) return;
    void loadAndPlay();
    return () => abortRef.current?.abort();
  }, [available, cacheKey, speechText, loadAndPlay]);

  useEffect(() => {
    finishedRef.current = false;
    setDone(false);
  }, [cacheKey, speechText]);

  if (available === false) {
    return (
      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
        {t("articleListenUnavailable")}
      </p>
    );
  }

  const status = loading
    ? t("articleListenGenerating")
    : playing
      ? t("vocabAiTutorAiSpeaking")
      : done
        ? t("vocabAiTutorDone")
        : error
          ? error
          : t("vocabAiTutorAiSpeaking");

  return (
    <div className="overflow-hidden rounded-xl bg-gradient-to-br from-emerald-50/90 via-zinc-50/40 to-white p-3 ring-1 ring-emerald-900/10 dark:from-emerald-950/30 dark:via-zinc-900 dark:to-zinc-900 dark:ring-emerald-800/25">
      <div className="mb-2 flex items-center gap-2">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/80 text-emerald-700 shadow-sm ring-1 ring-emerald-900/10 dark:bg-zinc-800 dark:text-emerald-300 dark:ring-white/10">
          <Volume2 className="h-3.5 w-3.5" strokeWidth={2} aria-hidden />
        </span>
        <p
          className="min-w-0 flex-1 text-[11px] leading-snug text-zinc-500 dark:text-zinc-400"
          aria-live="polite"
        >
          <span
            className={`mr-1.5 inline-block h-1.5 w-1.5 rounded-full ${
              loading
                ? "animate-pulse bg-amber-400"
                : playing
                  ? "bg-emerald-500"
                  : done
                    ? "bg-zinc-300"
                    : error
                      ? "bg-red-400"
                      : "bg-zinc-300"
            }`}
            aria-hidden
          />
          {status}
        </p>
      </div>
      {error ? (
        <button
          type="button"
          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
          onClick={() => void loadAndPlay()}
        >
          {t("articleListenRetry")}
        </button>
      ) : null}
      {audioUrl ? (
        <audio
          ref={audioRef}
          className="sr-only"
          src={audioUrl}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={markFinished}
        />
      ) : null}
    </div>
  );
}
