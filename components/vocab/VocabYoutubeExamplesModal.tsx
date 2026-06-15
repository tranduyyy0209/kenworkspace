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
import {
  loadYoutubeIframeApi,
  type YtPlayerApi,
} from "@/lib/youtube-watch";

type Props = {
  word: string;
  open: boolean;
  onClose: () => void;
};

/** 100/101/150 = owner disabled embed; 2 = invalid id. */
function isYoutubeEmbedError(code: number): boolean {
  return code === 2 || code === 100 || code === 101 || code === 150;
}

function VocabYoutubeClipPlayer({
  videoId,
  start,
  thumbnail,
  watchUrl,
  onEmbedFailed,
  onSeekReady,
}: {
  videoId: string;
  start: number;
  thumbnail: string;
  watchUrl: string;
  onEmbedFailed: () => void;
  onSeekReady: (seek: (time: number) => void) => void;
}) {
  const { t } = useI18n();
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YtPlayerApi | null>(null);
  const [embedFailed, setEmbedFailed] = useState(false);

  useEffect(() => {
    setEmbedFailed(false);
  }, [videoId, start]);

  useEffect(() => {
    if (embedFailed) onEmbedFailed();
  }, [embedFailed, onEmbedFailed]);

  useEffect(() => {
    let cancelled = false;
    const host = hostRef.current;
    if (!host || embedFailed) return;

    void loadYoutubeIframeApi().then(() => {
      if (cancelled || !window.YT?.Player || !hostRef.current) return;

      const player = new window.YT.Player(hostRef.current, {
        videoId,
        width: "100%",
        height: "100%",
        playerVars: {
          start: Math.floor(start),
          autoplay: 1,
          modestbranding: 1,
          rel: 0,
          cc_load_policy: 1,
          playsinline: 1,
          ...(typeof window !== "undefined"
            ? { origin: window.location.origin }
            : {}),
        },
        events: {
          onReady: (e) => {
            if (cancelled) return;
            playerRef.current = e.target;
            onSeekReady((time) => {
              try {
                e.target.seekTo(time, true);
                e.target.playVideo();
              } catch {
                /* ignore */
              }
            });
            try {
              e.target.seekTo(start, true);
              e.target.playVideo();
            } catch {
              /* ignore */
            }
          },
          onError: (e) => {
            if (isYoutubeEmbedError(e.data)) setEmbedFailed(true);
          },
        },
      });
      playerRef.current = player;
    });

    return () => {
      cancelled = true;
      onSeekReady(() => {});
      try {
        playerRef.current?.destroy();
      } catch {
        /* ignore */
      }
      playerRef.current = null;
    };
  }, [videoId, start, embedFailed, onSeekReady]);

  if (embedFailed) {
    return (
      <a
        href={watchUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="relative block aspect-video w-full overflow-hidden rounded-lg bg-zinc-900"
      >
        <Image
          src={thumbnail}
          alt=""
          fill
          className="object-cover opacity-80"
          unoptimized
        />
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/45 px-4 text-center text-white">
          <Play className="h-10 w-10 opacity-90" aria-hidden />
          <p className="text-sm font-semibold">{t("vocabYoutubeOpenOnYoutube")}</p>
          <p className="text-[11px] text-white/80">{t("vocabYoutubeEmbedBlocked")}</p>
        </div>
      </a>
    );
  }

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-black">
      <div ref={hostRef} className="h-full w-full" />
    </div>
  );
}

function ContextBlock({
  example,
  word,
}: {
  example: VocabYoutubeExample;
  word: string;
}) {
  const { t } = useI18n();
  const paragraphs =
    example.contextParagraphs.length > 0
      ? example.contextParagraphs
      : formatFallbackParagraphs(example);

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
  const [error, setError] = useState<string | null>(null);
  const [examples, setExamples] = useState<VocabYoutubeExample[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const seekRef = useRef<(time: number) => void>(() => {});
  const abortRef = useRef<AbortController | null>(null);

  const loadExamples = useCallback(async (w: string) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setError(null);
    setExamples([]);
    setSelectedIdx(0);

    try {
      const res = await authFetch(
        `/api/youtube/vocab-examples?word=${encodeURIComponent(w)}`,
        { signal: ctrl.signal },
      );
      const data = (await res.json()) as {
        examples?: VocabYoutubeExample[];
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? t("vocabYoutubeLoadError"));
        return;
      }
      setExamples(data.examples ?? []);
      if (!data.examples?.length) {
        setError(t("vocabYoutubeNoExamples"));
      }
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return;
      setError(t("vocabYoutubeLoadError"));
    } finally {
      if (!ctrl.signal.aborted) setLoading(false);
    }
  }, [t]);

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
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const handleSeekReady = useCallback((seek: (time: number) => void) => {
    seekRef.current = seek;
  }, []);

  const handleEmbedFailed = useCallback(() => {}, []);

  if (!open || typeof document === "undefined") return null;

  const selected = examples[selectedIdx] ?? null;

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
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
            <div className="flex flex-col items-center gap-2 py-10 px-2 text-center">
              <p className="text-sm text-zinc-600 dark:text-zinc-300">{error}</p>
            </div>
          ) : selected ? (
            <div className="space-y-3">
              <VocabYoutubeClipPlayer
                key={`${selected.videoId}-${selected.start}`}
                videoId={selected.videoId}
                start={selected.start}
                thumbnail={selected.thumbnail}
                watchUrl={selected.watchUrl}
                onEmbedFailed={handleEmbedFailed}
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
                  >
                    <Play className="h-3 w-3" aria-hidden />
                    {t("vocabYoutubeWatchAt").replace(
                      "{time}",
                      formatYoutubeTimestamp(selected.start),
                    )}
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
              <ContextBlock example={selected} word={word} />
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
