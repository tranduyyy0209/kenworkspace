"use client";

import { SpeakingFeedbackPanel } from "@/components/ielts-speaking/SpeakingFeedbackPanel";
import { SpeakingCriteriaBandTooltip } from "@/components/ielts-speaking/speaking-criteria-band-tooltip";
import {
  formatBandDisplay,
  type MockScoreAggregate,
} from "@/lib/ielts-speaking-mock-score";
import {
  wholePartCriteria,
  type SpeakingCriteriaBandAverages,
  type SpeakingPart,
} from "@/lib/ielts-speaking-feedback";
import type { TranslationKey } from "@/lib/i18n";
import { useI18n } from "@/components/i18n-provider";
import { useState } from "react";
import { ChevronDown } from "lucide-react";

const PART_ORDER: SpeakingPart[] = ["1", "2", "3"];

const CRITERIA: {
  key: keyof SpeakingCriteriaBandAverages;
  labelKey: TranslationKey;
}[] = [
  { key: "fluency_coherence", labelKey: "speakingFeedbackCriterionFC" },
  { key: "lexical_resource", labelKey: "speakingFeedbackCriterionLR" },
  { key: "grammatical_range", labelKey: "speakingFeedbackCriterionGRA" },
  { key: "pronunciation", labelKey: "speakingFeedbackCriterionPron" },
];

const PART_TITLE: Record<SpeakingPart, TranslationKey> = {
  "1": "speakingPart1",
  "2": "speakingPart2CueCard",
  "3": "speakingPart3",
};

export function SpeakingMockResults({
  result,
  onClose,
  uploadSkippedCount = 0,
  variant = "mock",
}: {
  result: MockScoreAggregate;
  onClose: () => void;
  uploadSkippedCount?: number;
  /** Compact layout for one Cam question practice. */
  variant?: "mock" | "singleQuestion";
}) {
  const { t } = useI18n();
  const singleQuestion = variant === "singleQuestion";
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const closeKey = singleQuestion
    ? "speakingCamQuestionPracticeBack"
    : "speakingMockResultsClose";
  const overallLabelKey = singleQuestion
    ? "speakingCamPracticeBand"
    : "speakingMockOverallBand";

  const scoredCount = result.questions.filter((q) => q.overall_band != null).length;
  const totalCount = result.questions.length;
  const criteriaOf = (part: SpeakingPart) =>
    wholePartCriteria(result.questions.flatMap((q) => (q.part === part && q.feedback ? [q.feedback] : [])));
  /** Null for a part scored answer by answer: each answer then shows its own bands. */
  const partCriteria = { "1": criteriaOf("1"), "2": criteriaOf("2"), "3": criteriaOf("3") };

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      {uploadSkippedCount > 0 ? (
        <p className="text-center text-xs text-amber-700 dark:text-amber-400">
          {t("speakingExamRunnerUploadSkipped").replace(
            "{n}",
            String(uploadSkippedCount),
          )}
        </p>
      ) : null}

      {/* Score summary: overall band + four criteria, visible without scrolling. */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-700 dark:bg-zinc-900">
        <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
          <div className="flex shrink-0 flex-col items-center sm:w-36 sm:border-r sm:border-zinc-200 sm:pr-5 sm:dark:border-zinc-700">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              {t(overallLabelKey)}
            </p>
            <p className="mt-1 font-mono text-5xl font-bold tabular-nums text-zinc-900 dark:text-zinc-50">
              {formatBandDisplay(result.mockOverallBand)}
            </p>
            {!singleQuestion && totalCount > 0 ? (
              <p className="mt-1 text-[11px] text-zinc-500">
                {t("speakingMockScoredCount")
                  .replace("{scored}", String(scoredCount))
                  .replace("{total}", String(totalCount))}
              </p>
            ) : null}
          </div>
          <div className="grid w-full flex-1 grid-cols-2 gap-2 sm:grid-cols-4">
            {CRITERIA.map(({ key, labelKey }) => {
              const band = result.criteriaOverall?.[key];
              return (
                <div
                  key={key}
                  className="rounded-xl bg-zinc-50 px-3 py-2.5 text-center dark:bg-zinc-800/70"
                >
                  <p className="font-mono text-xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                    {band != null ? formatBandDisplay(band) : "—"}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-tight text-zinc-500 dark:text-zinc-400">
                    {t(labelKey)}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {!singleQuestion ? (
          <div className="mt-4 grid grid-cols-3 gap-2 border-t border-zinc-100 pt-4 dark:border-zinc-800">
            {PART_ORDER.map((part) => {
              const ps = result.parts[part];
              return (
                <div key={part} className="text-center">
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {t(PART_TITLE[part])}
                  </p>
                  <SpeakingCriteriaBandTooltip
                    criteria={result.criteriaByPart[part]}
                    className="inline-block"
                  >
                    <p className="font-mono text-lg font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                      {formatBandDisplay(ps?.band ?? null)}
                    </p>
                  </SpeakingCriteriaBandTooltip>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Why: one line per criterion, for each part (bands belong to the part, not to one answer). */}
      {PART_ORDER.map((part) => {
        const criteria = partCriteria[part];
        if (!criteria) return null;
        return (
          <section
            key={part}
            className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900"
          >
            <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              {t(PART_TITLE[part])}
            </h3>
            <ul className="mt-2 space-y-2 text-sm leading-relaxed text-zinc-700 dark:text-zinc-200">
              {CRITERIA.map(({ key, labelKey }) => {
                const c = criteria[key];
                return (
                  <li key={key}>
                    <span className="font-semibold">
                      {t(labelKey)} {formatBandDisplay(c.band)}:
                    </span>{" "}
                    {c.summary}
                    {c.to_improve.length ? (
                      <span className="block text-amber-800 dark:text-amber-300">→ {c.to_improve.join("; ")}</span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      {/* Detail: collapsed by default; flows with the page (no nested scroll box). */}
      <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900">
        <p className="border-b border-zinc-100 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
          {singleQuestion
            ? t("speakingCamPracticeFeedback")
            : t("speakingMockPerQuestion")}
        </p>
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {result.questions.map((q) => {
            const open = expandedId === q.questionId;
            const hasFeedback = Boolean(q.feedback);
            return (
              <li key={q.questionId}>
                <button
                  type="button"
                  onClick={() => setExpandedId(open ? null : q.questionId)}
                  disabled={!hasFeedback}
                  aria-expanded={open}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-zinc-50 disabled:cursor-default dark:hover:bg-zinc-800/60"
                >
                  <span className="min-w-0 flex-1">
                    {!singleQuestion ? (
                      <span className="text-[11px] text-zinc-500">{q.progressLabel}</span>
                    ) : null}
                    <span className="block truncate text-sm font-medium text-zinc-800 dark:text-zinc-100">
                      {singleQuestion
                        ? t("speakingMockShowDetail")
                        : q.questionText}
                    </span>
                  </span>
                  {hasFeedback ? (
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-zinc-400 transition ${open ? "rotate-180" : ""}`}
                      aria-hidden
                    />
                  ) : null}
                </button>
                {open && q.feedback ? (
                  <div className="border-t border-zinc-100 px-3 pb-3 pt-2 dark:border-zinc-800">
                    <SpeakingFeedbackPanel
                      part={q.part}
                      feedback={q.feedback}
                      fluency={q.fluency}
                      answerOnly={partCriteria[q.part] != null}
                      t={t}
                    />
                  </div>
                ) : null}
                {q.error && !q.feedback ? (
                  <p className="px-4 pb-3 text-xs text-red-600 dark:text-red-400">
                    {q.error === "no_answer"
                      ? t("speakingMockQuestionNoAnswer")
                      : t("speakingMockQuestionScoreFailed")}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>

      <button
        type="button"
        onClick={onClose}
        className="mx-auto rounded-xl bg-zinc-900 px-6 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
      >
        {t(closeKey)}
      </button>
    </div>
  );
}
