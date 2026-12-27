"use client";

import type { WritingBandSnapshot } from "@/lib/writing-band-history";
import { AlertCircle, ChevronDown, Lightbulb, Loader2 } from "lucide-react";
import { useState } from "react";
import {
  formatIeltsBand,
  type WritingFeedbackResult,
  type WritingFix,
} from "@/lib/ielts-writing-feedback";
import { diffSentences } from "@/lib/sentence-diff";
import { AutoTextarea } from "@/components/ielts/mistakes/mistake-ui";
import type { TranslationKey } from "@/lib/i18n";

/** Feedback saved before 2026-12-26 has a longer list of `edits`: its first ones, in the new shape. */
function fixesOf(feedback: WritingFeedbackResult): WritingFix[] {
  if (feedback.fixes) return feedback.fixes;
  return (feedback.edits ?? [])
    .slice(0, 3)
    .map((e) => ({ quote: e.quote, wrong: "", correct: e.suggestion, why: e.issue }));
}

/** One mistake: the sentence and the rule first, the correction only after a try. */
function FixCard({
  fix,
  index,
  compare,
  t,
}: {
  fix: WritingFix;
  index: number;
  /** `correct` is the whole sentence, so its new words can be marked. */
  compare: boolean;
  t: (key: TranslationKey) => string;
}) {
  const [attempt, setAttempt] = useState("");
  const [shown, setShown] = useState(false);
  const at = fix.wrong ? fix.quote.indexOf(fix.wrong) : -1;
  return (
    <li className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-800/60">
      <p className="text-base leading-relaxed text-zinc-900 dark:text-zinc-100">
        <span className="mr-2 font-semibold text-zinc-400">{index + 1}.</span>
        {at >= 0 ? (
          <>
            {fix.quote.slice(0, at)}
            <mark className="rounded bg-rose-100 px-0.5 text-rose-900 dark:bg-rose-500/25 dark:text-rose-100">
              {fix.wrong}
            </mark>
            {fix.quote.slice(at + fix.wrong.length)}
          </>
        ) : (
          fix.quote
        )}
      </p>
      <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">{fix.why}</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-start">
        <AutoTextarea
          value={attempt}
          onChange={(e) => setAttempt(e.target.value)}
          placeholder={t("writingFeedbackTryPlaceholder")}
          aria-label={t("writingFeedbackTryPlaceholder")}
          maxHeight={2000}
        />
        {shown ? null : (
          <button
            type="button"
            onClick={() => setShown(true)}
            className="shrink-0 rounded-xl border border-zinc-200 px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            {t("writingFeedbackShowAnswer")}
          </button>
        )}
      </div>
      {shown ? (
        <p className="mt-3 rounded-lg bg-emerald-50/70 px-3 py-2 text-base leading-relaxed text-zinc-800 dark:bg-emerald-950/25 dark:text-zinc-200">
          {compare
            ? diffSentences(fix.quote, fix.correct).after.map((w, i) => (
                <span
                  key={i}
                  className={w.changed ? "font-semibold text-emerald-700 dark:text-emerald-300" : undefined}
                >
                  {i ? " " : ""}
                  {w.text}
                </span>
              ))
            : fix.correct}
        </p>
      ) : null}
    </li>
  );
}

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
  const [showEssay, setShowEssay] = useState(false);
  const fixes = fixesOf(feedback);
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

      {feedback.main_issue ? (
        <p className="text-base font-medium leading-relaxed text-zinc-900 dark:text-zinc-100">
          {feedback.main_issue}
        </p>
      ) : null}

      {fixes.length > 0 ? (
        <div>
          <h3 className="mb-2 text-sm font-semibold text-zinc-800 dark:text-zinc-100">
            {t("writingFeedbackFixesTitle")}
          </h3>
          <ol className="space-y-2">
            {fixes.map((fix, i) => (
              <FixCard key={`${i}-${fix.quote}`} fix={fix} index={i} compare={Boolean(feedback.fixes)} t={t} />
            ))}
          </ol>
        </div>
      ) : null}

      {feedback.improved_answer?.trim() ? (
        <div>
          <button
            type="button"
            onClick={() => setShowEssay((v) => !v)}
            aria-expanded={showEssay}
            className="flex items-center gap-1 text-sm font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
          >
            {t("writingFeedbackImprovedAnswer")}
            <ChevronDown className={`h-4 w-4 transition ${showEssay ? "rotate-180" : ""}`} />
          </button>
          {showEssay ? (
            <p className="mt-2 whitespace-pre-wrap rounded-xl border border-zinc-200 bg-white p-4 text-base leading-relaxed text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-200">
              {feedback.improved_answer.trim()}
            </p>
          ) : null}
        </div>
      ) : null}

      {history ? <BandTrend history={history} t={t} /> : null}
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
