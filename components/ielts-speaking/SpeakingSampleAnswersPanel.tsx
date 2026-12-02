"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, Lightbulb, Loader2, RefreshCw } from "lucide-react";
import type { SpeakingPart } from "@/lib/ielts-speaking-feedback";
import type { TranslationKey } from "@/lib/i18n";
import {
  appendCachedSampleAnswer,
  DEFAULT_SAMPLE_ANSWER_BATCH_SIZE,
  defaultSampleAnswerTags,
  isSampleAnswerBand65Quality,
  minSampleAnswerWords,
  readCachedSampleAnswers,
  SAMPLE_SEGMENT_STYLES,
  sampleAnswerWordCount,
  segmentTypesForPart,
  writeCachedSampleAnswers,
  type SampleAnswer,
} from "@/lib/speaking-sample-answers";

type Props = {
  part: SpeakingPart;
  questionId: string;
  questionText: string;
  locale: "en" | "vi";
  t: (key: TranslationKey) => string;
  compact?: boolean;
  /** Always-visible Band 6 / Band 7 quick actions (practice layout). */
  prominent?: boolean;
};

function HighlightedAnswer({
  sample,
  t,
}: {
  sample: SampleAnswer;
  t: (key: TranslationKey) => string;
}) {
  return (
    <div className="space-y-3 text-sm leading-relaxed text-zinc-800 dark:text-zinc-100">
      {sample.segments.map((seg, i) => {
        const style = SAMPLE_SEGMENT_STYLES[seg.type];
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

export function SpeakingSampleAnswersPanel({
  part,
  questionId,
  questionText,
  locale,
  t,
  compact = false,
  prominent = false,
}: Props) {
  const [panelOpen, setPanelOpen] = useState(false);
  const [samples, setSamples] = useState<SampleAnswer[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loadingBatch, setLoadingBatch] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [loadingOne, setLoadingOne] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadSessionRef = useRef(0);
  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hintKey =
    part === "2"
      ? "speakingSampleAnswersHintPart2"
      : part === "3"
        ? "speakingSampleAnswersHintPart3"
        : part === "1"
          ? "speakingSampleAnswersHintPart1"
          : "speakingSampleAnswersHint";

  const persistSamples = useCallback(
    (next: SampleAnswer[], immediate = false) => {
      const write = () => {
        writeCachedSampleAnswers(questionId, part, {
          samples: next,
          generatedAt: new Date().toISOString(),
          part,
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
    [questionId, part],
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
    ): Promise<SampleAnswer> => {
      const res = await fetch("/api/ielts-speaking/sample-answers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate_one",
          part,
          questionText,
          locale,
          tag,
          existingTags,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        sample?: SampleAnswer;
        error?: string;
      };
      if (!res.ok || !data.sample) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }
      return data.sample;
    },
    [part, questionText, locale],
  );

  const sampleErrorMessage = useCallback(
    (e: unknown) => {
      const detail = e instanceof Error ? e.message : "";
      return detail
        ? `${t("speakingSampleAnswersError")} (${detail})`
        : t("speakingSampleAnswersError");
    },
    [t],
  );

  const loadBatch = useCallback(async () => {
    const session = ++loadSessionRef.current;
    const tags = defaultSampleAnswerTags(part);
    const batchSize = Math.min(
      DEFAULT_SAMPLE_ANSWER_BATCH_SIZE,
      tags.length,
    );

    setLoadingBatch(true);
    setPendingCount(batchSize);
    setError(null);
    setSamples([]);
    setExpandedId(null);

    const collected: SampleAnswer[] = [];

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

    } catch (e) {
      if (loadSessionRef.current === session) {
        setError(sampleErrorMessage(e));
      }
    } finally {
      if (loadSessionRef.current === session) {
        setLoadingBatch(false);
        setPendingCount(0);
      }
    }
  }, [part, fetchOneSample, persistSamples, sampleErrorMessage]);

  useEffect(() => {
    loadSessionRef.current += 1;
    setSamples([]);
    setExpandedId(null);
    setPanelOpen(false);
    setError(null);
    setPendingCount(0);
    setLoadingBatch(false);
    const cached = readCachedSampleAnswers(questionId, part);
    if (cached?.samples.length) {
      setSamples(cached.samples);
    }
  }, [questionId, part]);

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
      const sample = await fetchOneSample(undefined, samples.map((s) => s.tag));
      const bundle = appendCachedSampleAnswer(questionId, part, sample);
      setSamples(bundle.samples);
      setExpandedId(sample.id);
    } catch (e) {
      setError(sampleErrorMessage(e));
    } finally {
      setLoadingOne(false);
    }
  }

  async function handleQuickBand(tag: string) {
    setLoadingOne(true);
    setError(null);
    setPanelOpen(true);
    try {
      const sample = await fetchOneSample(tag, samples.map((s) => s.tag));
      const bundle = appendCachedSampleAnswer(questionId, part, sample);
      setSamples(bundle.samples);
      setExpandedId(sample.id);
      setPanelOpen(true);
    } catch (e) {
      setError(sampleErrorMessage(e));
    } finally {
      setLoadingOne(false);
    }
  }

  const batchTarget = DEFAULT_SAMPLE_ANSWER_BATCH_SIZE;
  const countLabel =
    loadingBatch && samples.length > 0
      ? t("speakingSampleAnswersCountProgress")
          .replace("{n}", String(samples.length))
          .replace("{total}", String(batchTarget))
      : samples.length > 0
        ? t("speakingSampleAnswersCount").replace("{n}", String(samples.length))
        : t("speakingSampleAnswersDefault");

  const minWords = minSampleAnswerWords(part);

  return (
    <div className={compact ? "mt-4" : "mt-4 shrink-0"}>
      {prominent ? (
        <div className="space-y-2">
          <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">
            {t("speakingSampleAnswersDefault")}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={loadingOne}
              onClick={() => void handleQuickBand("Band 6")}
              className="inline-flex flex-1 items-center justify-center rounded-xl border border-sky-200 bg-sky-50 px-3 py-2.5 text-sm font-semibold text-sky-900 hover:bg-sky-100 disabled:opacity-50 dark:border-sky-900/50 dark:bg-sky-950/40 dark:text-sky-100"
            >
              {loadingOne ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : null}
              {t("speakingSampleBand6")}
            </button>
            <button
              type="button"
              disabled={loadingOne}
              onClick={() => void handleQuickBand("Band 7")}
              className="inline-flex flex-1 items-center justify-center rounded-xl border border-violet-200 bg-violet-50 px-3 py-2.5 text-sm font-semibold text-violet-900 hover:bg-violet-100 disabled:opacity-50 dark:border-violet-900/50 dark:bg-violet-950/40 dark:text-violet-100"
            >
              {t("speakingSampleBand7")}
            </button>
          </div>
        </div>
      ) : null}

      <div
        className={`overflow-hidden ${prominent ? "mt-3" : ""} rounded-xl ${
          prominent
            ? "bg-transparent"
            : "border border-zinc-200 bg-zinc-50/50 dark:border-zinc-700 dark:bg-zinc-900/50"
        }`}
      >
        {!prominent ? (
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
        ) : null}

        {panelOpen ? (
          <div
            className={
              prominent
                ? "pt-1"
                : "border-t border-zinc-200 px-4 pb-4 pt-3 dark:border-zinc-700"
            }
          >
            <p className="mb-3 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              {t(hintKey)}
            </p>

            <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              {segmentTypesForPart(part).map((type, index) => {
                const style = SAMPLE_SEGMENT_STYLES[type];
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
                {t("speakingSampleAnswersLoadingFirst")}
              </p>
            ) : (
              <ul className="space-y-2">
                {samples.map((sample, index) => {
                  const open = expandedId === sample.id;
                  const words = sampleAnswerWordCount(sample);
                  const qualityOk = isSampleAnswerBand65Quality(sample, part);
                  return (
                    <li
                      key={sample.id}
                      className="overflow-hidden rounded-lg border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedId(open ? null : sample.id)
                        }
                        className="flex w-full items-center gap-2 px-3 py-2.5 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
                      >
                        <span className="text-[10px] font-bold tabular-nums text-zinc-400">
                          {index + 1}
                        </span>
                        <span className="min-w-0 flex-1 text-xs font-medium text-zinc-800 dark:text-zinc-100">
                          {sample.tag}
                        </span>
                        <span className="shrink-0 text-[10px] tabular-nums text-zinc-400">
                          {words} {t("speakingSampleAnswersWordCount")}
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
                              {t("speakingSampleAnswersTooShort").replace(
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
                        label={t("speakingSampleAnswersLoadingMore")}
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
              {t("speakingSampleAnswersGenerateOne")}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
