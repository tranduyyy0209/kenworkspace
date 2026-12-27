"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { ExternalLink, Loader2, Play, X } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { decodeHtmlEntities } from "@/lib/decode-html-entities";
import { authFetch } from "@/lib/auth-context";
import {
  formatYoutubeTimestamp,
  highlightWordInText,
} from "@/lib/youtube-transcript-search";
import type { VocabYoutubeExample } from "@/lib/youtube-vocab-examples";
import { buildYoutubeEmbedUrl } from "@/lib/youtube-watch";

type Props = {
  word: string;
  open: boolean;
  onClose: () => void;
};

function VocabYoutubeClipPlayer({
  videoId,
  start,
  onSeekReady,
}: {
  videoId: string;
  start: number;
  onSeekReady: (seek: (time: number) => void) => void;
}) {
  const [playbackStart, setPlaybackStart] = useState(start);

  useEffect(() => {
    setPlaybackStart(start);
  }, [videoId, start]);

  useEffect(() => {
    onSeekReady((time) => setPlaybackStart(time));
    return () => onSeekReady(() => {});
  }, [onSeekReady, videoId]);

  const embedSrc = buildYoutubeEmbedUrl(videoId, playbackStart);

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-black">
      <iframe
        key={`${videoId}-${playbackStart}`}
        src={embedSrc}
        title="YouTube"
        className="h-full w-full border-0"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </div>
  );
}

function ContextBlock({
  example,
  word,
  captionLoading,
}: {
  example: VocabYoutubeExample;
  word: string;
  captionLoading: boolean;
}) {
  const { t } = useI18n();
  const paragraphs =
    example.contextParagraphs.length > 0
      ? example.contextParagraphs
      : formatFallbackParagraphs(example);

  if (captionLoading && paragraphs.length === 0) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50/80 px-3 py-3 text-xs text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800/40 dark:text-zinc-400">
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
        {t("vocabYoutubeCaptionLoading")}
      </div>
    );
  }

  if (paragraphs.length === 0) return null;

  return (
    <div className="space-y-2">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
        {t("vocabYoutubeContextLabel")}
      </p>
      <div className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50/80 px-3 py-2.5 dark:border-zinc-700 dark:bg-zinc-800/40">
        {paragraphs.map((line, i) => {
          const isTarget = i === example.targetParagraphIndex;
          const parts = isTarget ? highlightWordInText(line, word) : null;
          return (
            <p
              key={`${example.videoId}-ctx-${i}`}
              className={
                isTarget
                  ? "rounded-md bg-red-50 px-2 py-1.5 text-xs font-medium leading-relaxed text-red-950 dark:bg-red-950/40 dark:text-red-100"
                  : "text-xs leading-relaxed text-zinc-600 dark:text-zinc-300"
              }
            >
              {parts ? (
                <>
                  {parts.before}
                  <span className="font-bold underline decoration-red-400/70">
                    {parts.match}
                  </span>
                  {parts.after}
                </>
              ) : (
                line
              )}
            </p>
          );
        })}
      </div>
    </div>
  );
}

function formatFallbackParagraphs(example: VocabYoutubeExample): string[] {
  return example.context.map((line) => {
    const t = line.trim();
    if (!t) return t;
    const head = t.charAt(0).toUpperCase() + t.slice(1);
    return /[.!?]$/.test(head) ? head : `${head}.`;
  });
}

function UsageNote({ note }: { note: string }) {
  const { t } = useI18n();
  if (!note.trim()) return null;
  return (
    <div className="rounded-lg border border-sky-200/80 bg-sky-50/70 px-3 py-2.5 dark:border-sky-900/50 dark:bg-sky-950/30">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-sky-800 dark:text-sky-200">
        {t("vocabYoutubeWhyHere")}
      </p>
      <p className="mt-1 text-xs leading-relaxed text-sky-950 dark:text-sky-100">
        {note}
      </p>
    </div>
  );
}

export function VocabYoutubeExamplesModal({ word, open, onClose }: Props) {
  const { t } = useI18n();
  const [loading, setLoading] = useState(false);
  const [captionLoading, setCaptionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [examples, setExamples] = useState<VocabYoutubeExample[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const seekRef = useRef<(time: number) => void>(() => {});
  const abortRef = useRef<AbortController | null>(null);

  const loadCaptions = useCallback(
    async (w: string, preview: VocabYoutubeExample, signal: AbortSignal) => {
      setCaptionLoading(true);
      try {
        const params = new URLSearchParams({
          word: w,
          phase: "captions",
          videoId: preview.videoId,
          title: preview.title,
          channelTitle: preview.channelTitle,
          thumbnail: preview.thumbnail,
        });
        const res = await authFetch(`/api/youtube/vocab-examples?${params}`, {
          signal,
        });
        const data = (await res.json()) as {
          patch?: Partial<VocabYoutubeExample> | null;
        };
        if (signal.aborted) return;

        if (!data.patch) {
          setExamples((prev) => {
            const idx = prev.findIndex((ex) => ex.videoId === preview.videoId);
            if (idx < 0) return prev;
            const next = [...prev];
            next[idx] = { ...prev[idx]!, contextPending: false };
            return next;
          });
          return;
        }

        setExamples((prev) => {
          const idx = prev.findIndex((ex) => ex.videoId === preview.videoId);
          if (idx < 0) return prev;
          const merged = { ...prev[idx]!, ...data.patch };
          const next = [...prev];
          next[idx] = merged;
          return next;
        });

        if (data.patch.start && data.patch.start > 0) {
          seekRef.current(data.patch.start);
        }
      } catch (e) {
        if ((e as Error)?.name === "AbortError") return;
      } finally {
        if (!signal.aborted) setCaptionLoading(false);
      }
    },
    [],
  );

  const loadExamples = useCallback(async (w: string) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, 16_000);
    setLoading(true);
    setCaptionLoading(false);
    setError(null);
    setExamples([]);
    setSelectedIdx(0);

    try {
      const previewRes = await authFetch(
        `/api/youtube/vocab-examples?word=${encodeURIComponent(w)}&phase=preview`,
        { signal: ctrl.signal },
      );
      const previewData = (await previewRes.json()) as {
        examples?: VocabYoutubeExample[];
        error?: string;
      };
      if (!previewRes.ok) {
        setError(previewData.error ?? t("vocabYoutubeLoadError"));
        return;
      }
      const preview = previewData.examples ?? [];
      if (!preview.length) {
        setError(t("vocabYoutubeNoExamples"));
        return;
      }

      setExamples(preview);
      setLoading(false);

      void loadCaptions(w, preview[0]!, ctrl.signal);
    } catch (e) {
      if ((e as Error)?.name === "AbortError") {
        if (timedOut) setError(t("vocabYoutubeLoadError"));
        return;
      }
      setError(t("vocabYoutubeLoadError"));
    } finally {
      window.clearTimeout(timeoutId);
      setLoading(false);
    }
  }, [loadCaptions, t]);

  useEffect(() => {
    if (!open) return;
    const w = word.trim();
    if (w.length < 2) return;
    void loadExamples(w);
    return () => abortRef.current?.abort();
  }, [open, word, loadExamples]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Only this one closes, not the dialog it was opened from.
      e.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onClose]);

  const handleSeekReady = useCallback((seek: (time: number) => void) => {
    seekRef.current = seek;
  }, []);

  if (!open || typeof document === "undefined") return null;

  const selected = examples[selectedIdx] ?? null;

  return createPortal(
    <div
      // Part of the lookup tools: a click in here does not close them.
      data-lookup-ui="modal"
      // Above any dialog it is opened from (the Mistake log's is 9998).
      className="fixed inset-0 z-[10010] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="vocab-youtube-title"
    >
      <div
        className="flex max-h-[min(92vh,720px)] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-700">
          <h2
            id="vocab-youtube-title"
            className="text-sm font-semibold text-zinc-900 dark:text-zinc-100"
          >
            {t("vocabYoutubeTitle").replace("{word}", word.trim())}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            aria-label={t("ariaClose")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          {loading ? (
            <div className="flex flex-col items-center gap-2 py-12 text-sm text-zinc-500">
              <Loader2 className="h-5 w-5 animate-spin" />
              {t("vocabYoutubeLoading")}
            </div>
          ) : error && !examples.length ? (
            <div className="flex flex-col items-center gap-3 py-10 px-2 text-center">
              <p className="text-sm text-zinc-600 dark:text-zinc-300">{error}</p>
              <button
                type="button"
                onClick={() => void loadExamples(word.trim())}
                className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                {t("vocabYoutubeRetry")}
              </button>
            </div>
          ) : selected ? (
            <div className="space-y-3">
              <VocabYoutubeClipPlayer
                key={`${selected.videoId}-${selected.start}`}
                videoId={selected.videoId}
                start={selected.start}
                onSeekReady={handleSeekReady}
              />
              <div>
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  {decodeHtmlEntities(selected.title)}
                </p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                  <span>{decodeHtmlEntities(selected.channelTitle)}</span>
                  <button
                    type="button"
                    onClick={() => seekRef.current(selected.start)}
                    className="inline-flex items-center gap-0.5 font-semibold text-red-600 hover:underline dark:text-red-400"
                    disabled={selected.start <= 0 && selected.contextPending}
                  >
                    <Play className="h-3 w-3" aria-hidden />
                    {selected.start > 0
                      ? t("vocabYoutubeWatchAt").replace(
                          "{time}",
                          formatYoutubeTimestamp(selected.start),
                        )
                      : captionLoading
                        ? t("vocabYoutubeFindingMoment")
                        : t("vocabYoutubeWatchAt").replace("{time}", "0:00")}
                  </button>
                  <a
                    href={selected.watchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 hover:text-zinc-700 hover:underline dark:hover:text-zinc-200"
                  >
                    <ExternalLink className="h-3 w-3" aria-hidden />
                    {t("vocabYoutubeOpenOnYoutube")}
                  </a>
                </p>
              </div>
              <UsageNote note={selected.usageNote} />
              <ContextBlock
                example={selected}
                word={word}
                captionLoading={Boolean(captionLoading && selected.contextPending)}
              />
            </div>
          ) : null}

          {examples.length > 1 ? (
            <div className="mt-4 border-t border-zinc-100 pt-3 dark:border-zinc-800">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                {t("vocabYoutubeMoreExamples")}
              </p>
              <ul className="space-y-1.5">
                {examples.map((ex, idx) => (
                  <li key={`${ex.videoId}-${ex.start}`}>
                    <button
                      type="button"
                      onClick={() => setSelectedIdx(idx)}
                      className={`flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition ${
                        idx === selectedIdx
                          ? "border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-950/30"
                          : "border-zinc-200 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800/60"
                      }`}
                    >
                      <Image
                        src={ex.thumbnail}
                        alt=""
                        width={48}
                        height={27}
                        className="h-7 w-12 shrink-0 rounded object-cover"
                        unoptimized
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium text-zinc-800 dark:text-zinc-200">
                          {decodeHtmlEntities(ex.title)}
                        </span>
                        <span className="block truncate text-[10px] text-zinc-500">
                          {formatYoutubeTimestamp(ex.start)} ·{" "}
                          {decodeHtmlEntities(ex.channelTitle)}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
