"use client";

import { useMemo } from "react";
import { ClipboardList, Mic, Shuffle } from "lucide-react";
import type { Topic } from "@/lib/ielts-speaking-storage";
import type { SpeakingQuestionWithTopic } from "@/lib/ielts-speaking-storage";
import {
  SPEAKING_EXAM_DEFAULTS,
  speakingExamPoolStats,
  type SpeakingCustomExamConfig,
} from "@/lib/speaking-custom-exam";
import { useI18n } from "@/components/i18n-provider";

type Props = {
  topics: Topic[];
  questionCounts: Record<string, number>;
  pool: {
    part1: SpeakingQuestionWithTopic[];
    part2: SpeakingQuestionWithTopic[];
    part3: SpeakingQuestionWithTopic[];
  };
  config: SpeakingCustomExamConfig;
  onConfigChange: (config: SpeakingCustomExamConfig) => void;
  onStartContinuous: () => void;
  onStartManual: () => void;
  disabled?: boolean;
};

function toggleTopicId(current: string[], id: string): string[] {
  return current.includes(id)
    ? current.filter((v) => v !== id)
    : [...current, id];
}

export function SpeakingCustomExamBuilder({
  topics,
  questionCounts,
  pool,
  config,
  onConfigChange,
  onStartContinuous,
  onStartManual,
  disabled = false,
}: Props) {
  const { t } = useI18n();

  const selectedTopicIds = config.topicIds;

  const stats = useMemo(
    () => speakingExamPoolStats(pool, selectedTopicIds),
    [pool, selectedTopicIds],
  );

  const canStart =
    !disabled &&
    selectedTopicIds.length > 0 &&
    stats.part1 >= 1 &&
    stats.part2 >= 1 &&
    stats.part3 >= 1;

  const totalPlanned =
    Math.min(config.part1Count, stats.part1) +
    Math.min(1, stats.part2) +
    Math.min(config.part3Count, stats.part3);

  function setTopicIds(topicIds: string[]) {
    onConfigChange({ ...config, topicIds });
  }

  return (
    <section className="rounded-2xl border border-zinc-900/10 bg-zinc-900 p-4 text-white shadow-sm dark:border-zinc-100/10 dark:bg-zinc-100 dark:text-zinc-900 sm:p-5">
      <div className="flex items-start gap-2">
        <ClipboardList className="mt-0.5 h-5 w-5 shrink-0 opacity-80" />
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">{t("speakingCustomExamTitle")}</h2>
          <p className="mt-1 text-xs leading-relaxed text-zinc-300 dark:text-zinc-600">
            {t("speakingCustomExamDesc")}
          </p>
        </div>
      </div>

      {topics.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-white/20 px-3 py-6 text-center text-xs text-zinc-300 dark:border-zinc-400 dark:text-zinc-600">
          {t("speakingCustomExamNoTopics")}
        </p>
      ) : (
        <>
          <div className="mt-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-300 dark:text-zinc-600">
                {t("speakingCustomExamTopicsLabel")}
              </p>
              <button
                type="button"
                onClick={() =>
                  setTopicIds(
                    config.topicIds.length === topics.length
                      ? []
                      : topics.map((topic) => topic.id),
                  )
                }
                className="text-[11px] font-medium text-zinc-300 underline-offset-2 hover:underline dark:text-zinc-600"
              >
                {config.topicIds.length === topics.length
                  ? t("speakingCustomExamClearTopics")
                  : t("speakingCustomExamSelectAllTopics")}
              </button>
            </div>
            <ul className="flex flex-wrap gap-1.5">
              {topics.map((topic) => {
                const active = selectedTopicIds.includes(topic.id);
                const count = questionCounts[topic.id] ?? 0;
                return (
                  <li key={topic.id}>
                    <button
                      type="button"
                      onClick={() =>
                        setTopicIds(toggleTopicId(config.topicIds, topic.id))
                      }
                      className={`rounded-lg border px-2.5 py-1.5 text-left text-xs font-medium transition ${
                        active
                          ? "border-white bg-white text-zinc-900 dark:border-zinc-900 dark:bg-zinc-900 dark:text-zinc-100"
                          : "border-white/20 bg-transparent text-zinc-200 hover:border-white/40 dark:border-zinc-400 dark:text-zinc-700"
                      }`}
                    >
                      <span>{topic.name}</span>
                      {count > 0 ? (
                        <span className="ml-1 opacity-60">({count})</span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-zinc-300 dark:text-zinc-600">
                {t("speakingCustomExamPart1Count")}
              </span>
              <input
                type="number"
                min={1}
                max={Math.max(1, stats.part1)}
                value={config.part1Count}
                onChange={(e) =>
                  onConfigChange({
                    ...config,
                    part1Count: Number(e.target.value) || SPEAKING_EXAM_DEFAULTS.part1Count,
                  })
                }
                className="w-full rounded-lg border border-white/20 bg-white/10 px-2.5 py-2 text-sm text-white outline-none focus:border-white/50 dark:border-zinc-400 dark:bg-zinc-900/5 dark:text-zinc-900"
              />
              <span className="text-[10px] text-zinc-400 dark:text-zinc-500">
                {t("speakingCustomExamPoolAvailable").replace("{n}", String(stats.part1))}
              </span>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-zinc-300 dark:text-zinc-600">
                {t("speakingCustomExamPart2Count")}
              </span>
              <input
                type="number"
                value={1}
                readOnly
                className="w-full rounded-lg border border-white/10 bg-white/5 px-2.5 py-2 text-sm text-zinc-300 dark:border-zinc-300 dark:bg-zinc-900/5 dark:text-zinc-600"
              />
              <span className="text-[10px] text-zinc-400 dark:text-zinc-500">
                {t("speakingCustomExamPoolAvailable").replace("{n}", String(stats.part2))}
              </span>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-zinc-300 dark:text-zinc-600">
                {t("speakingCustomExamPart3Count")}
              </span>
              <input
                type="number"
                min={1}
                max={Math.max(1, stats.part3)}
                value={config.part3Count}
                onChange={(e) =>
                  onConfigChange({
                    ...config,
                    part3Count: Number(e.target.value) || SPEAKING_EXAM_DEFAULTS.part3Count,
                  })
                }
                className="w-full rounded-lg border border-white/20 bg-white/10 px-2.5 py-2 text-sm text-white outline-none focus:border-white/50 dark:border-zinc-400 dark:bg-zinc-900/5 dark:text-zinc-900"
              />
              <span className="text-[10px] text-zinc-400 dark:text-zinc-500">
                {t("speakingCustomExamPoolAvailable").replace("{n}", String(stats.part3))}
              </span>
            </label>
          </div>

          <p className="mt-3 text-xs text-zinc-300 dark:text-zinc-600">
            {t("speakingCustomExamTotalPlanned").replace("{n}", String(totalPlanned))}
          </p>

          {!canStart ? (
            <p className="mt-2 text-xs text-amber-200 dark:text-amber-800">
              {t("speakingCustomExamInsufficientPool")}
            </p>
          ) : null}

          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              disabled={!canStart}
              onClick={onStartContinuous}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-zinc-900 transition hover:bg-zinc-100 disabled:opacity-40 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
            >
              <Mic className="h-4 w-4" />
              {t("speakingExamContinuous")}
            </button>
            <button
              type="button"
              disabled={!canStart}
              onClick={onStartManual}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/25 px-4 py-3 text-sm font-medium text-white transition hover:border-white/50 disabled:opacity-40 dark:border-zinc-400 dark:text-zinc-900 dark:hover:border-zinc-600"
            >
              <Shuffle className="h-4 w-4" />
              {t("speakingExamManual")}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
