"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { authFetch } from "@/lib/auth-context";
import { ChevronDown, Lightbulb, Loader2, RefreshCw } from "lucide-react";
import type { TranslationKey } from "@/lib/i18n";
import {
  appendCachedWritingSample,
  DEFAULT_WRITING_SAMPLE_BATCH_SIZE,
  defaultWritingSampleTags,
  isWritingSampleBand65Quality,
  minWritingSampleWords,
  readCachedWritingSamples,
  segmentTypesForTask,
  writeCachedWritingSamples,
  WRITING_SAMPLE_SEGMENT_STYLES,
  writingSampleWordCount,
  type WritingSampleAnswer,
  type WritingTask,
} from "@/lib/writing-sample-answers";

type Props = {
  task: WritingTask;
  promptId: string;
  promptText: string;
  locale: "en" | "vi";
  t: (key: TranslationKey) => string;
  compact?: boolean;
};

function HighlightedAnswer({
  sample,
  t,
}: {
  sample: WritingSampleAnswer;
  t: (key: TranslationKey) => string;
}) {
  return (
    <div className="space-y-3 text-sm leading-relaxed text-zinc-800 dark:text-zinc-100">
      {sample.segments.map((seg, i) => {
        const style = WRITING_SAMPLE_SEGMENT_STYLES[seg.type];
        return (
          <div key={`${sample.id}-${i}`}>
            <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              {i + 1}. {t(style.labelKey as TranslationKey)}
            </p>
            <p
              className={style.className}
              title={t(style.labelKey as TranslationKey)}
            >
              {seg.text}
            </p>
          </div>
        );
      })}
    </div>
  );
}

function SampleSkeleton({ label }: { label: string }) {
  return (
    <li className="overflow-hidden rounded-lg border border-dashed border-zinc-200 bg-white/60 dark:border-zinc-700 dark:bg-zinc-900/40">
      <div className="flex items-center gap-2 px-3 py-2.5">
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-zinc-400" />
        <span className="text-xs text-zinc-500 dark:text-zinc-400">{label}</span>
      </div>
    </li>
  );
}

export function WritingSampleAnswersPanel({
  task,
  promptId,
  promptText,
  locale,
  t,
  compact = false,
}: Props) {
  const [panelOpen, setPanelOpen] = useState(false);
  const [samples, setSamples] = useState<WritingSampleAnswer[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loadingBatch, setLoadingBatch] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [loadingOne, setLoadingOne] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadSessionRef = useRef(0);
  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hintKey =
    task === 1
      ? "writingSampleAnswersHintTask1"
      : "writingSampleAnswersHintTask2";

  const persistSamples = useCallback(
    (next: WritingSampleAnswer[], immediate = false) => {
      const write = () => {
        writeCachedWritingSamples(promptId, task, {
          samples: next,
          generatedAt: new Date().toISOString(),
          task,
        });
      };
      if (immediate) {
        if (persistTimerRef.current) {
          clearTimeout(persistTimerRef.current);
          persistTimerRef.current = null;
        }
        write();
        return;
      }
      if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
      persistTimerRef.current = setTimeout(() => {
        persistTimerRef.current = null;
        write();
      }, 350);
    },
    [promptId, task],
  );

  useEffect(() => {
    return () => {
      if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
    };
  }, []);

  const fetchOneSample = useCallback(
    async (
      tag: string | undefined,
      existingTags: string[],
    ): Promise<WritingSampleAnswer> => {
      const res = await authFetch("/api/ielts-writing/sample-answers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate_one",
          task,
          promptText,
          locale,
          tag,
          existingTags,
        }),
      });
      const data = (await res.json()) as {
        sample?: WritingSampleAnswer;
        error?: string;
      };
      if (!res.ok || !data.sample) {
        throw new Error(data.error ?? "Failed to load sample");
      }
      return data.sample;
    },
    [task, promptText, locale],
  );

  const loadBatch = useCallback(async () => {
    const session = ++loadSessionRef.current;
    const tags = defaultWritingSampleTags(task);
    const batchSize = Math.min(DEFAULT_WRITING_SAMPLE_BATCH_SIZE, tags.length);

    setLoadingBatch(true);
    setPendingCount(batchSize);
    setError(null);
    setSamples([]);
    setExpandedId(null);

    const collected: WritingSampleAnswer[] = [];

    try {
      const first = await fetchOneSample(tags[0], []);
      if (loadSessionRef.current !== session) return;

      collected.push(first);
      setSamples([first]);
      setExpandedId(first.id);
      setPendingCount(batchSize - 1);
      persistSamples(collected, true);

      const restTags = tags.slice(1, batchSize);
      const concurrency = 2;
      let cursor = 0;
      async function worker() {
        while (cursor < restTags.length) {
          const offset = cursor;
          const tag = restTags[offset]!;
          cursor += 1;
          try {
            const sample = await fetchOneSample(tag, tags.slice(0, offset + 1));
            if (loadSessionRef.current !== session) return;

            setSamples((prev) => {
              const next = [...prev, sample].sort(
                (a, b) => tags.indexOf(a.tag) - tags.indexOf(b.tag),
              );
              persistSamples(next);
              return next;
            });
            setPendingCount((n) => Math.max(0, n - 1));
          } catch {
            if (loadSessionRef.current === session) {
              setPendingCount((n) => Math.max(0, n - 1));
            }
          }
        }
      }
      await Promise.all(
        Array.from({ length: Math.min(concurrency, restTags.length) }, () =>
          worker(),
        ),
      );
      if (loadSessionRef.current === session) {
        setSamples((current) => {
          persistSamples(current, true);
          return current;
        });
      }
    } catch {
      if (loadSessionRef.current === session) {
        setError(t("writingSampleAnswersError"));
      }
    } finally {
      if (loadSessionRef.current === session) {
        setLoadingBatch(false);
        setPendingCount(0);
      }
    }
  }, [task, fetchOneSample, persistSamples, t]);

  useEffect(() => {
    loadSessionRef.current += 1;
    setSamples([]);
    setExpandedId(null);
    setPanelOpen(false);
    setError(null);
    setPendingCount(0);
    setLoadingBatch(false);
    const cached = readCachedWritingSamples(promptId, task);
    if (cached?.samples.length) {
      setSamples(cached.samples);
    }
  }, [promptId, task]);

  async function handleOpen() {
    const nextOpen = !panelOpen;
    setPanelOpen(nextOpen);
    if (nextOpen && samples.length === 0 && !loadingBatch) {
      await loadBatch();
    }
  }

  async function handleGenerateOne() {
    setLoadingOne(true);
    setError(null);
    try {
      const sample = await fetchOneSample(
        undefined,
        samples.map((s) => s.tag),
      );
      const bundle = appendCachedWritingSample(promptId, task, sample);
      setSamples(bundle.samples);
      setExpandedId(sample.id);
    } catch {
      setError(t("writingSampleAnswersError"));
    } finally {
      setLoadingOne(false);
    }
  }

  const batchTarget = DEFAULT_WRITING_SAMPLE_BATCH_SIZE;
  const countLabel =
    loadingBatch && samples.length > 0
      ? t("writingSampleAnswersCountProgress")
          .replace("{n}", String(samples.length))
          .replace("{total}", String(batchTarget))
      : samples.length > 0
        ? t("writingSampleAnswersCount").replace("{n}", String(samples.length))
        : t("writingSampleAnswersDefault");

  const minWords = minWritingSampleWords(task);

  return (
    <div className={compact ? "mt-4" : "mt-4 shrink-0"}>
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50/50 dark:border-zinc-700 dark:bg-zinc-900/50">
        <button
          type="button"
          onClick={() => void handleOpen()}
          className="flex w-full items-center gap-2.5 px-4 py-3 text-left hover:bg-zinc-100/80 dark:hover:bg-zinc-800/50"
          aria-expanded={panelOpen}
        >
          <Lightbulb
            className="h-4 w-4 shrink-0 text-zinc-500 dark:text-zinc-400"
            aria-hidden
          />
          <span className="min-w-0 flex-1 text-sm font-semibold text-zinc-900 dark:text-zinc-50">
            {countLabel}
          </span>
          {loadingBatch ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-zinc-400" />
          ) : (
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-zinc-400 transition ${panelOpen ? "rotate-180" : ""}`}
              aria-hidden
            />
          )}
        </button>

        {panelOpen ? (
          <div className="border-t border-zinc-200 px-4 pb-4 pt-3 dark:border-zinc-700">
            <p className="mb-3 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              {t("writingSampleAnswersHint")} {t(hintKey)}
            </p>

            <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              {segmentTypesForTask(task).map((type, index) => {
                const style = WRITING_SAMPLE_SEGMENT_STYLES[type];
                return (
                  <span key={type} className="inline-flex items-center gap-1.5">
                    <span className="tabular-nums text-zinc-400">
                      {index + 1}.
                    </span>
                    {t(style.labelKey as TranslationKey)}
                  </span>
                );
              })}
            </div>

            {error ? (
              <p className="mb-2 text-xs text-red-600 dark:text-red-400">
                {error}
              </p>
            ) : null}

            {loadingBatch && samples.length === 0 ? (
              <p className="py-6 text-center text-xs text-zinc-500">
                {t("writingSampleAnswersLoadingFirst")}
              </p>
            ) : (
              <ul className="space-y-2">
                {samples.map((sample, index) => {
                  const open = expandedId === sample.id;
                  const words = writingSampleWordCount(sample);
                  const qualityOk = isWritingSampleBand65Quality(sample, task);
                  return (
                    <li
                      key={sample.id}
                      className="overflow-hidden rounded-lg border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedId(open ? null : sample.id)}
                        className="flex w-full items-center gap-2 px-3 py-2.5 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
                      >
                        <span className="text-[10px] font-bold tabular-nums text-zinc-400">
                          {index + 1}
                        </span>
                        <span className="min-w-0 flex-1 text-xs font-medium text-zinc-800 dark:text-zinc-100">
                          {sample.tag}
                        </span>
                        <span className="shrink-0 text-[10px] tabular-nums text-zinc-400">
                          {words} {t("writingSampleAnswersWordCount")}
                        </span>
                        <ChevronDown
                          className={`h-3.5 w-3.5 shrink-0 text-zinc-400 transition ${open ? "rotate-180" : ""}`}
                        />
                      </button>
                      {open ? (
                        <div className="border-t border-zinc-100 px-3 py-3 dark:border-zinc-800">
                          <HighlightedAnswer sample={sample} t={t} />
                          {!qualityOk ? (
                            <p className="mt-2 text-[10px] text-amber-700 dark:text-amber-300">
                              {t("writingSampleAnswersTooShort").replace(
                                "{min}",
                                String(minWords),
                              )}
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
                {pendingCount > 0
                  ? Array.from({ length: pendingCount }, (_, i) => (
                      <SampleSkeleton
                        key={`pending-${i}`}
                        label={t("writingSampleAnswersLoadingMore")}
                      />
                    ))
                  : null}
              </ul>
            )}

            <button
              type="button"
              onClick={() => void handleGenerateOne()}
              disabled={loadingOne || loadingBatch}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
            >
              {loadingOne ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              {t("writingSampleAnswersGenerateOne")}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
