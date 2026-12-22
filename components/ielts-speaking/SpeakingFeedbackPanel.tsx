"use client";

import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  ListChecks,
  PencilLine,
  Sparkles,
} from "lucide-react";
import { useState } from "react";
import {
  formatIeltsBand,
  type SpeakingFeedbackCriterion,
  type SpeakingFeedbackResult,
} from "@/lib/ielts-speaking-feedback";
import type { SpeakingFluencyMetrics } from "@/lib/ielts-speaking-fluency";
import type { TranslationKey } from "@/lib/i18n";

const FOCUS_LABEL: Record<
  SpeakingFeedbackResult["edits"][number]["focus"],
  TranslationKey
> = {
  fluency: "speakingFeedbackFocusFluency",
  vocabulary: "speakingFeedbackFocusVocabulary",
  grammar: "speakingFeedbackFocusGrammar",
  pronunciation: "speakingFeedbackFocusPronunciation",
  content: "speakingFeedbackFocusContent",
};

const CRITERION_KEYS: {
  id: keyof SpeakingFeedbackResult["criteria"];
  titleKey: TranslationKey;
}[] = [
  { id: "fluency_coherence", titleKey: "speakingFeedbackCriterionFC" },
  { id: "lexical_resource", titleKey: "speakingFeedbackCriterionLR" },
  { id: "grammatical_range", titleKey: "speakingFeedbackCriterionGRA" },
  { id: "pronunciation", titleKey: "speakingFeedbackCriterionPron" },
];

function BandPill({ band, large }: { band: number; large?: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-lg bg-zinc-900 font-bold tabular-nums text-white dark:bg-zinc-100 dark:text-zinc-900 ${
        large ? "min-w-[4.5rem] px-3 py-2 text-2xl" : "min-w-[2.75rem] px-2 py-1 text-sm"
      }`}
    >
      {formatIeltsBand(band)}
    </span>
  );
}

function CriterionBlock({
  title,
  data,
  t,
}: {
  title: string;
  data: SpeakingFeedbackCriterion;
  t: (key: TranslationKey) => string;
}) {
  const [open, setOpen] = useState(true);
  return (
    <div className="rounded-xl border border-zinc-200/90 bg-white dark:border-zinc-700 dark:bg-zinc-900/80">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left"
      >
        <span className="min-w-0 flex-1 text-sm font-semibold text-zinc-800 dark:text-zinc-100">
          {title}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <BandPill band={data.band} />
          {open ? (
            <ChevronUp className="h-4 w-4 text-zinc-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-zinc-400" />
          )}
        </span>
      </button>
      {open ? (
        <div className="space-y-3 border-t border-zinc-100 px-4 pb-4 pt-3 dark:border-zinc-800">
          <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
            {data.summary}
          </p>
          {data.strengths.length > 0 ? (
            <div>
              <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                {t("speakingFeedbackStrengths")}
              </p>
              <ul className="space-y-1 text-sm text-zinc-600 dark:text-zinc-400">
                {data.strengths.map((s, i) => (
                  <li key={i} className="flex gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    <span>{s}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {data.to_improve.length > 0 ? (
            <div>
              <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-amber-800 dark:text-amber-400">
                {t("speakingFeedbackToImprove")}
              </p>
              <ul className="space-y-1 text-sm text-zinc-600 dark:text-zinc-400">
                {data.to_improve.map((s, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                    <span>{s}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function FluencyStats({
  fluency,
  t,
}: {
  fluency: SpeakingFluencyMetrics;
  t: (key: TranslationKey) => string;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 rounded-xl border border-zinc-200 bg-white p-3 text-center text-xs dark:border-zinc-700 dark:bg-zinc-800/60 sm:grid-cols-4">
      <div>
        <p className="font-semibold text-zinc-900 dark:text-zinc-100">
          {fluency.wordsPerMinute}
        </p>
        <p className="text-zinc-500">{t("speakingFluencyWpm")}</p>
      </div>
      <div>
        <p className="font-semibold text-zinc-900 dark:text-zinc-100">
          {fluency.wordCount}
        </p>
        <p className="text-zinc-500">{t("speakingFluencyWords")}</p>
      </div>
      <div>
        <p className="font-semibold text-zinc-900 dark:text-zinc-100">
          {fluency.fillerCount}
        </p>
        <p className="text-zinc-500">{t("speakingFluencyFillers")}</p>
      </div>
      <div>
        <p className="font-semibold text-zinc-900 dark:text-zinc-100">
          {fluency.durationSec}s
        </p>
        <p className="text-zinc-500">{t("speakingFluencyDuration")}</p>
      </div>
      {fluency.speech ? (
        <div className="col-span-2 border-t border-zinc-100 pt-2 text-left text-zinc-600 dark:border-zinc-700 dark:text-zinc-300 sm:col-span-4">
          <p>
            <span className="font-semibold text-zinc-800 dark:text-zinc-100">{t("speakingHesitationTitle")}: </span>
            {Object.entries(fluency.speech.fillers).length
              ? Object.entries(fluency.speech.fillers)
                  .sort((a, b) => b[1] - a[1])
                  .map(([w, n]) => `“${w}” ×${n}`)
                  .join(" · ")
              : t("speakingHesitationNoFillers")}
          </p>
          <p className="mt-0.5">
            {t("speakingHesitationPauses")
              .replace("{n}", String(fluency.speech.pauseCount))
              .replace("{long}", String(fluency.speech.longPauseCount))
              .replace("{max}", String(fluency.speech.longestPauseSec))}
          </p>
        </div>
      ) : null}
    </div>
  );
}

export function SpeakingFeedbackPanel({
  part,
  feedback,
  fluency,
  uniformBands,
  onDismiss,
  t,
}: {
  part: "1" | "2" | "3";
  feedback: SpeakingFeedbackResult;
  fluency?: SpeakingFluencyMetrics;
  uniformBands?: boolean;
  onDismiss?: () => void;
  t: (key: TranslationKey) => string;
}) {
  return (
    <div
      className="mt-4 space-y-4 rounded-2xl border border-amber-200/80 bg-gradient-to-b from-amber-50/90 to-white p-4 shadow-sm dark:border-amber-900/50 dark:from-amber-950/30 dark:to-zinc-900"
      role="region"
      aria-label={t("speakingFeedbackPanelAria")}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <Lightbulb
            className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400"
            strokeWidth={1.75}
          />
          <div>
            <p className="text-sm font-semibold text-amber-950 dark:text-amber-100">
              {t("speakingFeedbackTitle").replace("{part}", part)}
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-amber-900/80 dark:text-amber-200/80">
              {t("speakingFeedbackDisclaimer")}
            </p>
          </div>
        </div>
        {onDismiss ? (
          <button
            type="button"
            onClick={onDismiss}
            className="text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-300"
          >
            {t("speakingFeedbackDismiss")}
          </button>
        ) : null}
      </div>

      {uniformBands ? (
        <p className="flex items-start gap-2 rounded-lg border border-amber-300/80 bg-amber-100/80 px-3 py-2 text-xs text-amber-950 dark:border-amber-700 dark:bg-amber-900/50 dark:text-amber-100">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {t("speakingFeedbackUniformBandsWarning")}
        </p>
      ) : null}

      {fluency ? <FluencyStats fluency={fluency} t={t} /> : null}

      <div className="flex flex-col gap-4 rounded-xl border border-zinc-200/90 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900/60 sm:flex-row sm:items-center">
        <div className="flex items-center gap-4">
          <BandPill band={feedback.overall_band} large />
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              {t("speakingFeedbackOverallBand")}
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {t("speakingFeedbackOverallBandHint")}
            </p>
          </div>
        </div>
        <div className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-4">
          {CRITERION_KEYS.map((c) => (
            <div
              key={c.id}
              className="flex flex-col items-center gap-1 rounded-lg bg-zinc-50 px-2 py-2 text-center dark:bg-zinc-800/80"
            >
              <BandPill band={feedback.criteria[c.id].band} />
              <span className="text-[10px] font-medium leading-tight text-zinc-600 dark:text-zinc-400">
                {t(c.titleKey)}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {CRITERION_KEYS.map((c) => (
          <CriterionBlock
            key={c.id}
            title={t(c.titleKey)}
            data={feedback.criteria[c.id]}
            t={t}
          />
        ))}
      </div>

      {feedback.edits.length > 0 ? (
        <div>
          <div className="mb-2 flex items-center gap-2">
            <PencilLine className="h-4 w-4 text-zinc-500" />
            <h3 className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">
              {t("speakingFeedbackEditsTitle")}
            </h3>
          </div>
          <ul className="space-y-3">
            {feedback.edits.map((edit, i) => (
              <li
                key={i}
                className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-700 dark:bg-zinc-800/60"
              >
                <span className="mb-2 inline-block rounded-md bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300">
                  {t(FOCUS_LABEL[edit.focus])}
                </span>
                {edit.quote ? (
                  <p className="mb-2 border-l-2 border-zinc-300 pl-3 text-sm italic text-zinc-600 dark:border-zinc-600 dark:text-zinc-400">
                    &ldquo;{edit.quote}&rdquo;
                  </p>
                ) : null}
                <p className="text-sm text-zinc-700 dark:text-zinc-300">
                  <span className="font-medium text-zinc-900 dark:text-zinc-100">
                    {t("speakingFeedbackIssue")}:{" "}
                  </span>
                  {edit.issue}
                </p>
                <p className="mt-1.5 text-sm text-zinc-700 dark:text-zinc-300">
                  <span className="font-medium text-emerald-800 dark:text-emerald-400">
                    {t("speakingFeedbackSuggestion")}:{" "}
                  </span>
                  {edit.suggestion}
                </p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {feedback.next_steps.length > 0 ? (
        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-800/40">
          <div className="mb-2 flex items-center gap-2">
            <ListChecks className="h-4 w-4 text-zinc-500" />
            <h3 className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">
              {t("speakingFeedbackNextSteps")}
            </h3>
          </div>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm text-zinc-700 dark:text-zinc-300">
            {feedback.next_steps.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        </div>
      ) : null}

      {feedback.improved_answer?.trim() ? (
        <div className="rounded-xl border border-emerald-200/90 bg-emerald-50/60 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/25">
          <div className="mb-2 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            <h3 className="text-sm font-semibold text-emerald-950 dark:text-emerald-100">
              {t("speakingFeedbackImprovedAnswer")}
            </h3>
          </div>
          <p className="mb-2 text-xs text-emerald-900/80 dark:text-emerald-200/80">
            {t("speakingFeedbackImprovedAnswerHint")}
          </p>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
            {feedback.improved_answer.trim()}
          </p>
        </div>
      ) : null}
    </div>
  );
}
