"use client";

import { Volume2 } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useI18n } from "@/components/i18n-provider";
import {
  buildArticleListenPlan,
  injectArticleListenMarkers,
  setActiveArticleListenSentence,
} from "@/lib/article-listen-dom";
import {
  articleTtsAvailable,
  fetchArticleTtsAudioUrl,
  type ArticleTtsProgress,
} from "@/lib/article-tts-client";
import {
  buildArticleListenTimeline,
} from "@/lib/article-tts-text";
import { findActiveArticleSentenceIndex } from "@/lib/engoo-article-audio-sync";

type Props = {
  cacheKey: string;
  title: string;
  html: string;
  articleBodyRef: RefObject<HTMLDivElement | null>;
  /** Slim layout for bookmarklet popup. */
  compact?: boolean;
};

export function ArticleListenPlayer({
  cacheKey,
  title,
  html,
  articleBodyRef,
  compact = false,
}: Props) {
  const { t } = useI18n();
  const [planReady, setPlanReady] = useState(0);

  const listenPlan = useMemo(() => {
    void planReady;
    return buildArticleListenPlan(articleBodyRef.current, title);
  }, [title, html, articleBodyRef, planReady]);

  const speechText = listenPlan?.speechText ?? "";
  const allSentences = listenPlan?.allSentences ?? [];
  const titleSentenceCount = listenPlan?.titleSentences.length ?? 0;

  const audioRef = useRef<HTMLAudioElement>(null);
  const timelineEndRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const prevActiveRef = useRef(-1);
  const ttsKeyRef = useRef("");

  const [available, setAvailable] = useState<boolean | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<ArticleTtsProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void articleTtsAvailable().then(setAvailable);
  }, []);

  const injectedKeyRef = useRef("");

  useEffect(() => {
    if (!html) return;
    const root = articleBodyRef.current;
    if (!root?.textContent?.trim()) return;

    const injectKey = `${cacheKey}:${html.length}:${html.slice(0, 64)}`;
    if (injectedKeyRef.current === injectKey) return;

    const plan = buildArticleListenPlan(root, title);
    if (!plan?.bodySentences.length) return;

    injectArticleListenMarkers(root, plan.bodySentences);
    injectedKeyRef.current = injectKey;
    setPlanReady((n) => n + 1);
  }, [html, title, cacheKey, articleBodyRef]);

  const loadAudio = useCallback(async () => {
    if (!speechText.trim() || !available) return;
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setLoading(true);
    setError(null);
    setProgress(null);
    try {
      const url = await fetchArticleTtsAudioUrl(
        `${cacheKey}:${speechText.length}:${speechText.slice(0, 80)}`,
        speechText,
        setProgress,
        ac.signal,
      );
      if (ac.signal.aborted) return;
      setAudioUrl(url);
    } catch (err) {
      if (ac.signal.aborted) return;
      setError(err instanceof Error ? err.message : t("articleListenUnavailable"));
    } finally {
      if (!ac.signal.aborted) setLoading(false);
    }
  }, [available, cacheKey, speechText, t]);

  useEffect(() => {
    if (!available || !speechText.trim()) return;
    const ttsKey = `${cacheKey}:${speechText}`;
    if (ttsKeyRef.current === ttsKey) return;
    ttsKeyRef.current = ttsKey;
    setAudioUrl(null);
    void loadAudio();
    return () => abortRef.current?.abort();
  }, [available, cacheKey, speechText, loadAudio]);

  useEffect(() => {
    timelineEndRef.current = allSentences.length
      ? buildArticleListenTimeline(allSentences, 1).at(-1)?.endTime ?? 1
      : 0;
  }, [allSentences]);

  const syncHighlight = useCallback(() => {
    const el = audioRef.current;
    if (!el || !allSentences.length) return;
    if (Number.isFinite(el.duration) && el.duration > 0) {
      timelineEndRef.current = el.duration;
    }
    const timed = buildArticleListenTimeline(
      allSentences,
      timelineEndRef.current,
    );
    const activeGlobal = findActiveArticleSentenceIndex(el.currentTime, timed);
    const active =
      activeGlobal >= titleSentenceCount
        ? activeGlobal - titleSentenceCount
        : -1;
    if (active === prevActiveRef.current) return;
    prevActiveRef.current = active;
    setActiveArticleListenSentence(active);
  }, [allSentences, titleSentenceCount]);

  const onAudioLoadedMetadata = useCallback(() => {
    const el = audioRef.current;
    if (el && Number.isFinite(el.duration) && el.duration > 0) {
      timelineEndRef.current = el.duration;
    }
    syncHighlight();
  }, [syncHighlight]);

  useEffect(() => {
    prevActiveRef.current = -1;
    setActiveArticleListenSentence(-1);
    setAudioUrl(null);
    ttsKeyRef.current = "";
    injectedKeyRef.current = "";
  }, [cacheKey]);

  if (available === false) return null;
  if (!html) return null;

  const progressLabel =
    progress && progress.total > 1
      ? t("articleListenProgress")
          .replace("{current}", String(progress.current))
          .replace("{total}", String(progress.total))
      : t("articleListenGenerating");

  return (
    <div
      className={
        compact
          ? "mb-3 overflow-hidden rounded-xl bg-gradient-to-br from-emerald-50/95 to-white p-2.5 ring-1 ring-emerald-900/10 dark:from-emerald-950/40 dark:to-zinc-900 dark:ring-emerald-800/30"
          : "mb-8 overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-50/90 via-zinc-50/40 to-white p-4 shadow-[0_2px_12px_-4px_rgba(16,185,129,0.15)] ring-1 ring-emerald-900/10 dark:from-emerald-950/30 dark:via-zinc-900 dark:to-zinc-900 dark:ring-emerald-800/25 sm:p-5"
      }
    >
      <div className={compact ? "mb-1.5 flex items-center gap-1.5" : "mb-2 flex items-center gap-2"}>
        <span
          className={
            compact
              ? "flex h-6 w-6 items-center justify-center rounded-md bg-white/90 text-emerald-700 ring-1 ring-emerald-900/10 dark:bg-zinc-800 dark:text-emerald-300"
              : "flex h-8 w-8 items-center justify-center rounded-lg bg-white/80 text-emerald-700 shadow-sm ring-1 ring-emerald-900/10 dark:bg-zinc-800 dark:text-emerald-300 dark:ring-white/10"
          }
        >
          <Volume2 className={compact ? "h-3 w-3" : "h-4 w-4"} strokeWidth={2} aria-hidden />
        </span>
        <div className="min-w-0">
          <p
            className={
              compact
                ? "text-[9px] font-bold uppercase tracking-[0.16em] text-emerald-800/90 dark:text-emerald-300/90"
                : "text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-800/90 dark:text-emerald-300/90"
            }
          >
            {t("articleListenLabel")}
          </p>
          {!compact ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {t("articleListenSubtitle")}
            </p>
          ) : null}
        </div>
      </div>

      {!listenPlan ? (
        <p className={compact ? "text-[11px] text-zinc-500" : "text-sm text-zinc-500 dark:text-zinc-400"}>
          {progressLabel}
        </p>
      ) : loading && !audioUrl ? (
        <p className={compact ? "text-[11px] text-zinc-500" : "text-sm text-zinc-500 dark:text-zinc-400"}>
          {progressLabel}
        </p>
      ) : error ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className={compact ? "text-[11px] text-red-600 dark:text-red-300" : "text-sm text-red-600 dark:text-red-300"}>
            {error}
          </p>
          <button
            type="button"
            className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
            onClick={() => void loadAudio()}
          >
            {t("articleListenRetry")}
          </button>
        </div>
      ) : audioUrl ? (
        <audio
          ref={audioRef}
          controls
          className={
            compact
              ? "h-9 w-full accent-emerald-600 dark:accent-emerald-500"
              : "h-11 w-full accent-emerald-600 dark:accent-emerald-500"
          }
          src={audioUrl}
          onLoadedMetadata={onAudioLoadedMetadata}
          onDurationChange={onAudioLoadedMetadata}
          onTimeUpdate={syncHighlight}
          onSeeking={syncHighlight}
          onPlay={syncHighlight}
          onEnded={() => {
            prevActiveRef.current = -1;
            setActiveArticleListenSentence(-1);
          }}
        >
          <track kind="captions" />
        </audio>
      ) : null}
    </div>
  );
}
