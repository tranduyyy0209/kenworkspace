"use client";

import type { WritingBandSnapshot } from "@/lib/writing-band-history";
import {
  AlertCircle,
  BookOpenCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  ListChecks,
  ListTree,
  Loader2,
  PencilLine,
  Sparkles,
} from "lucide-react";
import { useState } from "react";
import {
  formatIeltsBand,
  type WritingFeedbackCriterion,
  type WritingFeedbackResult,
} from "@/lib/ielts-writing-feedback";
import type { TranslationKey } from "@/lib/i18n";

const PARAGRAPH_COMMENT_KEYS: {
  id: keyof WritingFeedbackResult["paragraph_feedback"][number]["comments"];
  labelKey: TranslationKey;
}[] = [
  { id: "task", labelKey: "writingFeedbackCommentTask" },
  { id: "coherence", labelKey: "writingFeedbackCommentCoherence" },
  { id: "grammar", labelKey: "writingFeedbackCommentGrammar" },
  { id: "lexical", labelKey: "writingFeedbackCommentLexical" },
];

function ParagraphFeedbackCard({
  data,
  t,
}: {
  data: WritingFeedbackResult["paragraph_feedback"][number];
  t: (key: TranslationKey) => string;
}) {
  const [open, setOpen] = useState(true);
  return (
    <div className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-800/60">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left"
      >
        <span className="text-xs font-semibold uppercase tracking-wide text-zinc-700 dark:text-zinc-200">
          {data.label}
        </span>
        {open ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-zinc-400" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" />
        )}
      </button>
      {open ? (
        <div className="space-y-3 border-t border-zinc-100 px-4 pb-4 pt-3 dark:border-zinc-800">
          {data.original ? (
            <p className="border-l-2 border-zinc-300 pl-3 text-sm italic text-zinc-600 dark:border-zinc-600 dark:text-zinc-400">
              &ldquo;{data.original}&rdquo;
            </p>
          ) : null}
          <ul className="space-y-1.5 text-sm text-zinc-700 dark:text-zinc-300">
            {PARAGRAPH_COMMENT_KEYS.map(({ id, labelKey }) =>
              data.comments[id] ? (
                <li key={id}>
                  <span className="font-medium text-zinc-900 dark:text-zinc-100">
                    {t(labelKey)}:{" "}
                  </span>
                  {data.comments[id]}
                </li>
              ) : null,
            )}
          </ul>
          {data.rewrite ? (
            <div className="rounded-lg bg-emerald-50/70 p-3 dark:bg-emerald-950/25">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-emerald-800 dark:text-emerald-400">
                {t("writingFeedbackParagraphRewrite")}
              </p>
              <p className="text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
                {data.rewrite}
              </p>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

const FOCUS_LABEL: Record<
  WritingFeedbackResult["edits"][number]["focus"],
  TranslationKey
> = {
  task: "writingFeedbackFocusTask",
  cohesion: "writingFeedbackFocusCohesion",
  vocabulary: "writingFeedbackFocusVocabulary",
  grammar: "writingFeedbackFocusGrammar",
  naturalness: "writingFeedbackFocusNaturalness",
};

const CRITERION_KEYS: {
  id: keyof WritingFeedbackResult["criteria"];
  titleKey: TranslationKey;
  task1Key?: TranslationKey;
}[] = [
  {
    id: "task_achievement",
    titleKey: "writingFeedbackCriterionTA",
    task1Key: "writingFeedbackCriterionTA1",
  },
  {
    id: "coherence_cohesion",
    titleKey: "writingFeedbackCriterionCC",
  },
  {
    id: "lexical_resource",
    titleKey: "writingFeedbackCriterionLR",
  },
  {
    id: "grammatical_range",
    titleKey: "writingFeedbackCriterionGRA",
  },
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
  data: WritingFeedbackCriterion;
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
                {t("writingFeedbackStrengths")}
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
                {t("writingFeedbackToImprove")}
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

const SNAPSHOT_KEY: Record<keyof WritingFeedbackResult["criteria"], keyof WritingBandSnapshot> = {
  task_achievement: "ta",
  coherence_cohesion: "cc",
  lexical_resource: "lr",
  grammatical_range: "gra",
};

/** "+0.5" / "−1" next to a band, against the attempt before. */
function BandDelta({ now, before }: { now: number; before: number | undefined }) {
  if (before == null) return null;
  const d = Math.round((now - before) * 10) / 10;
  if (d === 0) return <span className="text-[10px] font-semibold text-zinc-400">=</span>;
  return (
    <span
      className={`text-[10px] font-bold tabular-nums ${
        d > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
      }`}
    >
      {d > 0 ? "▲ +" : "▼ −"}
      {Math.abs(d)}
    </span>
  );
}

/** Overall band of each attempt, oldest → newest, as a small bar row. */
function BandTrend({ history, t }: { history: WritingBandSnapshot[]; t: (key: TranslationKey) => string }) {
  if (history.length < 2) return null;
  const min = 3;
  const max = 9;
  return (
    <div className="rounded-xl border border-zinc-200/90 bg-white px-4 py-3 dark:border-zinc-700 dark:bg-zinc-900/60">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
        {t("writingBandTrendTitle").replace("{n}", String(history.length))}
      </p>
      <div className="flex h-20 items-end gap-1.5">
        {history.map((h, i) => {
          const pct = Math.max(6, ((h.overall - min) / (max - min)) * 100);
          const last = i === history.length - 1;
          return (
            <div key={`${h.at}-${i}`} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${new Date(h.at).toLocaleDateString()} · ${h.words} words · TA ${h.ta} CC ${h.cc} LR ${h.lr} GRA ${h.gra}`}>
              <span className="text-[10px] font-semibold tabular-nums text-zinc-600 dark:text-zinc-300">
                {formatIeltsBand(h.overall)}
              </span>
              <div
                className={`w-full max-w-8 rounded-t ${last ? "bg-amber-500" : "bg-zinc-300 dark:bg-zinc-600"}`}
                style={{ height: `${pct}%` }}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function WritingFeedbackPanel({
  task,
  feedback,
  imageFallback,
  uniformBands,
  history,
  onDismiss,
  t,
}: {
  task: 1 | 2;
  feedback: WritingFeedbackResult;
  imageFallback?: boolean;
  uniformBands?: boolean;
  /** Every scored attempt, the current one last: shows the change since the one before. */
  history?: WritingBandSnapshot[];
  onDismiss?: () => void;
  t: (key: TranslationKey) => string;
}) {
  const previous = history && history.length >= 2 ? history[history.length - 2] : undefined;
  return (
    <div
      className="mt-4 space-y-4 rounded-2xl border border-amber-200/80 bg-gradient-to-b from-amber-50/90 to-white p-4 shadow-sm dark:border-amber-900/50 dark:from-amber-950/30 dark:to-zinc-900"
      role="region"
      aria-label={t("writingFeedbackPanelAria")}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <Lightbulb
            className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400"
            strokeWidth={1.75}
          />
          <div>
            <p className="text-sm font-semibold text-amber-950 dark:text-amber-100">
              {t("writingFeedbackTitle").replace("{task}", String(task))}
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-amber-900/80 dark:text-amber-200/80">
              {t("writingFeedbackDisclaimer")}
            </p>
          </div>
        </div>
        {onDismiss ? (
          <button
            type="button"
            onClick={onDismiss}
            className="text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-300"
          >
            {t("writingFeedbackDismiss")}
          </button>
        ) : null}
      </div>

      {imageFallback ? (
        <p className="flex items-start gap-2 rounded-lg bg-amber-100/60 px-3 py-2 text-xs text-amber-950 dark:bg-amber-900/40 dark:text-amber-100">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {t("writingFeedbackImageFallback")}
        </p>
      ) : null}

      {uniformBands ? (
        <p className="flex items-start gap-2 rounded-lg border border-amber-300/80 bg-amber-100/80 px-3 py-2 text-xs text-amber-950 dark:border-amber-700 dark:bg-amber-900/50 dark:text-amber-100">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {t("writingFeedbackUniformBandsWarning")}
        </p>
      ) : null}

      <div className="flex flex-col gap-4 rounded-xl border border-zinc-200/90 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900/60 sm:flex-row sm:items-center">
        <div className="flex items-center gap-4">
          <BandPill band={feedback.overall_band} large />
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              {t("writingFeedbackOverallBand")} <BandDelta now={feedback.overall_band} before={previous?.overall} />
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {t("writingFeedbackOverallBandHint")}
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
              <BandDelta
                now={feedback.criteria[c.id].band}
                before={previous ? (previous[SNAPSHOT_KEY[c.id]] as number) : undefined}
              />
              <span className="text-[10px] font-medium leading-tight text-zinc-600 dark:text-zinc-400">
                {t(task === 1 && c.task1Key ? c.task1Key : c.titleKey)}
              </span>
            </div>
          ))}
        </div>
      </div>

      {history ? <BandTrend history={history} t={t} /> : null}

      <div className="grid gap-2 sm:grid-cols-2">
        {CRITERION_KEYS.map((c) => (
          <CriterionBlock
            key={c.id}
            title={t(
              task === 1 && c.task1Key ? c.task1Key : c.titleKey,
            )}
            data={feedback.criteria[c.id]}
            t={t}
          />
        ))}
      </div>

      {(feedback.paragraph_feedback ?? []).length > 0 ? (
        <div>
          <div className="mb-2 flex items-center gap-2">
            <ListTree className="h-4 w-4 text-zinc-500" />
            <h3 className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">
              {t("writingFeedbackParagraphTitle")}
            </h3>
          </div>
          <div className="space-y-2">
            {(feedback.paragraph_feedback ?? []).map((p, i) => (
              <ParagraphFeedbackCard key={i} data={p} t={t} />
            ))}
          </div>
        </div>
      ) : null}

      {feedback.structure_guide ? (
        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-800/40">
          <div className="mb-2 flex items-center gap-2">
            <ListTree className="h-4 w-4 text-zinc-500" />
            <h3 className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">
              {t("writingFeedbackStructureTitle")}
            </h3>
          </div>
          <p className="mb-3 inline-block rounded-md bg-zinc-100 px-2 py-1 text-xs font-medium text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200">
            {feedback.structure_guide.task_type}
          </p>
          {feedback.structure_guide.key_tips.length > 0 ? (
            <ul className="mb-3 space-y-1.5 text-sm text-zinc-700 dark:text-zinc-300">
              {feedback.structure_guide.key_tips.map((tip, i) => (
                <li key={i} className="flex gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-400" />
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {feedback.structure_guide.outline.length > 0 ? (
            <ol className="space-y-2.5">
              {feedback.structure_guide.outline.map((step, i) => (
                <li
                  key={i}
                  className="rounded-lg border border-zinc-100 bg-zinc-50 p-3 dark:border-zinc-700 dark:bg-zinc-900/50"
                >
                  <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {step.section}
                  </p>
                  <p className="mt-0.5 text-sm text-zinc-700 dark:text-zinc-300">
                    {step.guidance}
                  </p>
                  {step.sample_sentence ? (
                    <p className="mt-1.5 border-l-2 border-zinc-300 pl-3 text-sm italic text-zinc-600 dark:border-zinc-600 dark:text-zinc-400">
                      &ldquo;{step.sample_sentence}&rdquo;
                    </p>
                  ) : null}
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      ) : null}

      {(feedback.vocabulary ?? []).length > 0 ? (
        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-800/40">
          <div className="mb-2 flex items-center gap-2">
            <BookOpenCheck className="h-4 w-4 text-zinc-500" />
            <h3 className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">
              {t("writingFeedbackVocabTitle")}
            </h3>
          </div>
          <ul className="grid gap-2 sm:grid-cols-2">
            {(feedback.vocabulary ?? []).map((v, i) => (
              <li
                key={i}
                className="rounded-lg border border-zinc-100 bg-zinc-50 p-3 dark:border-zinc-700 dark:bg-zinc-900/50"
              >
                <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {v.word}{" "}
                  <span className="text-xs font-normal italic text-zinc-500 dark:text-zinc-400">
                    ({v.word_type})
                  </span>
                </p>
                <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">
                  {v.definition}
                </p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {feedback.edits.length > 0 ? (
        <div>
          <div className="mb-2 flex items-center gap-2">
            <PencilLine className="h-4 w-4 text-zinc-500" />
            <h3 className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">
              {t("writingFeedbackEditsTitle")}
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
                    {t("writingFeedbackIssue")}:{" "}
                  </span>
                  {edit.issue}
                </p>
                <p className="mt-1.5 text-sm text-zinc-700 dark:text-zinc-300">
                  <span className="font-medium text-emerald-800 dark:text-emerald-400">
                    {t("writingFeedbackSuggestion")}:{" "}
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
              {t("writingFeedbackNextSteps")}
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
              {t("writingFeedbackImprovedAnswer")}
            </h3>
          </div>
          <p className="mb-2 text-xs text-emerald-900/80 dark:text-emerald-200/80">
            {t("writingFeedbackImprovedAnswerHint")}
          </p>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
            {feedback.improved_answer.trim()}
          </p>
        </div>
      ) : null}
    </div>
  );
}

export function WritingReviewButton({
  task,
  wordCount,
  minWords,
  loading,
  disabled,
  onClick,
  t,
}: {
  task: 1 | 2;
  wordCount: number;
  minWords: number;
  loading: boolean;
  disabled: boolean;
  onClick: () => void;
  t: (key: TranslationKey) => string;
}) {
  const short = wordCount < minWords;
  return (
    <div className="mt-3 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled || loading || short}
        className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-amber-700 dark:hover:bg-amber-600"
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Lightbulb className="h-4 w-4" strokeWidth={2} />
        )}
        {t("writingFeedbackReviewBtn").replace("{task}", String(task))}
      </button>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        {short
          ? t("writingFeedbackMinWords")
              .replace("{min}", String(minWords))
              .replace("{count}", String(wordCount))
          : t("writingFeedbackWordCountOk").replace("{count}", String(wordCount))}
      </p>
    </div>
  );
}
