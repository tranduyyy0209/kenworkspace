"use client";

import { SpeakingFeedbackPanel } from "@/components/ielts-speaking/SpeakingFeedbackPanel";
import { SpeakingCriteriaBandTooltip } from "@/components/ielts-speaking/speaking-criteria-band-tooltip";
import {
  formatBandDisplay,
  type MockScoreAggregate,
} from "@/lib/ielts-speaking-mock-score";
import {
  criteriaBandsFromFeedback,
  type SpeakingPart,
} from "@/lib/ielts-speaking-feedback";
import type { TranslationKey } from "@/lib/i18n";
import { useI18n } from "@/components/i18n-provider";
import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

const PART_ORDER: SpeakingPart[] = ["1", "2", "3"];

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
  const [expandedId, setExpandedId] = useState<string | null>(
    result.questions.find((q) => q.feedback)?.questionId ?? null,
  );

  const titleKey = singleQuestion
    ? "speakingCamPracticeResultsTitle"
    : "speakingMockResultsTitle";
  const subtitleKey = singleQuestion
    ? "speakingCamPracticeResultsSubtitle"
    : "speakingMockResultsSubtitle";
  const closeKey = singleQuestion
    ? "speakingCamQuestionPracticeBack"
    : "speakingMockResultsClose";
  const overallLabelKey = singleQuestion
    ? "speakingCamPracticeBand"
    : "speakingMockOverallBand";

  return (
    <div className="flex w-full max-w-2xl flex-col gap-6 text-center">
      <div>
        <h2 className="text-xl font-semibold text-emerald-700 dark:text-emerald-400">
          {t(titleKey)}
        </h2>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          {t(subtitleKey)}
        </p>
        {uploadSkippedCount > 0 ? (
          <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
            {t("speakingExamRunnerUploadSkipped").replace(
              "{n}",
              String(uploadSkippedCount),
            )}
          </p>
        ) : null}
      </div>

      <div className="rounded-2xl border-2 border-amber-500/40 bg-amber-50/80 px-6 py-5 dark:border-amber-600/50 dark:bg-amber-950/30">
        <p className="text-xs font-semibold uppercase tracking-wide text-amber-800/80 dark:text-amber-300/90">
          {t(overallLabelKey)}
        </p>
        <SpeakingCriteriaBandTooltip
          criteria={result.criteriaOverall}
          className="mt-1 inline-block"
        >
          <p className="font-mono text-5xl font-bold tabular-nums text-amber-900 dark:text-amber-100">
            {formatBandDisplay(result.mockOverallBand)}
          </p>
        </SpeakingCriteriaBandTooltip>
        {(() => {
          const scored = result.questions.filter(
            (q) => q.overall_band != null,
          ).length;
          const total = result.questions.length;
          if (total === 0) return null;
          return (
            <p className="mt-1 text-[10px] text-amber-900/60 dark:text-amber-200/60">
              {t("speakingMockScoredCount")
                .replace("{scored}", String(scored))
                .replace("{total}", String(total))}
            </p>
          );
        })()}
      </div>

      {!singleQuestion ? (
      <div className="grid grid-cols-3 gap-3 text-left">
        {PART_ORDER.map((part) => {
          const ps = result.parts[part];
          return (
            <div
              key={part}
              className="rounded-xl border border-zinc-200 bg-white px-3 py-3 dark:border-zinc-600 dark:bg-zinc-800"
            >
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                {t(PART_TITLE[part])}
              </p>
              <SpeakingCriteriaBandTooltip
                criteria={result.criteriaByPart[part]}
                className="mt-1 inline-block"
              >
                <p className="font-mono text-2xl font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                  {formatBandDisplay(ps?.band ?? null)}
                </p>
              </SpeakingCriteriaBandTooltip>
              {ps ? (
                <p className="mt-0.5 text-[10px] text-zinc-500">
                  {t("speakingMockPartQuestions").replace(
                    "{n}",
                    String(ps.questionCount),
                  )}
                </p>
              ) : (
                <p className="mt-0.5 text-[10px] text-zinc-400">
                  {t("speakingMockPartNoScore")}
                </p>
              )}
            </div>
          );
        })}
      </div>
      ) : null}

      <div className="max-h-[min(42vh,28rem)] w-full overflow-y-auto rounded-xl border border-zinc-200 bg-white text-left dark:border-zinc-700 dark:bg-zinc-800/80">
        <p className="sticky top-0 border-b border-zinc-200 bg-zinc-50 px-4 py-2 text-xs font-semibold text-zinc-700 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200">
          {singleQuestion
            ? t("speakingCamPracticeFeedback")
            : t("speakingMockPerQuestion")}
        </p>
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-700">
          {result.questions.map((q) => {
            const open = expandedId === q.questionId;
            const hasFeedback = Boolean(q.feedback);
            return (
              <li key={q.questionId}>
                <button
                  type="button"
                  onClick={() =>
                    setExpandedId(open ? null : q.questionId)
                  }
                  disabled={!hasFeedback}
                  className="flex w-full items-center gap-2 px-4 py-3 text-left hover:bg-zinc-50 disabled:cursor-default dark:hover:bg-zinc-800/80"
                >
                  {hasFeedback ? (
                    open ? (
                      <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" />
                    ) : (
                      <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" />
                    )
                  ) : (
                    <span className="inline-block h-4 w-4 shrink-0" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="text-xs text-zinc-500">{q.progressLabel}</span>
                    <span className="mt-0.5 block truncate text-sm font-medium text-zinc-800 dark:text-zinc-100">
                      {q.questionText.slice(0, 120)}
                      {q.questionText.length > 120 ? "…" : ""}
                    </span>
                  </span>
                  <SpeakingCriteriaBandTooltip
                    criteria={criteriaBandsFromFeedback(q.feedback)}
                    className="shrink-0"
                  >
                    <span className="font-mono text-lg font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                      {q.overall_band != null
                        ? formatBandDisplay(q.overall_band)
                        : "—"}
                    </span>
                  </SpeakingCriteriaBandTooltip>
                </button>
                {open && q.feedback ? (
                  <div className="border-t border-zinc-100 px-2 pb-3 pt-2 dark:border-zinc-700">
                    <SpeakingFeedbackPanel
                      part={q.part}
                      feedback={q.feedback}
                      fluency={q.fluency}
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
        className="mx-auto rounded-xl bg-amber-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-amber-700 dark:bg-amber-700 dark:hover:bg-amber-600"
      >
        {t(closeKey)}
      </button>
    </div>
  );
}
