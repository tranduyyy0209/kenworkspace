"use client";

import { Check, AlertTriangle, AlertCircle } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import type { DiaryCheckResult, DiaryErrorType } from "@/lib/diary-check-feedback";

type Props = {
  result: DiaryCheckResult;
  onApply?: () => void;
  applyBusy?: boolean;
};

const TYPE_LABELS: Record<DiaryErrorType, string> = {
  spelling: "Spelling",
  grammar: "Grammar",
  punctuation: "Punctuation",
  word_choice: "Word Choice",
  sentence_structure: "Sentence Structure",
};

const TYPE_COLORS: Record<DiaryErrorType, string> = {
  spelling: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
  grammar: "bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300",
  punctuation: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300",
  word_choice: "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
  sentence_structure: "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300",
};

export function DiaryCheckPanel({ result, onApply, applyBusy }: Props) {
  const { t } = useI18n();

  const isClean = result.status === "clean";
  const isMajor = result.status === "major";

  const containerStyles = isClean
    ? "border-emerald-200/70 bg-emerald-50/70 text-emerald-950 dark:border-emerald-800/50 dark:bg-emerald-950/25 dark:text-emerald-100"
    : isMajor
      ? "border-red-200/70 bg-red-50/60 text-red-950 dark:border-red-800/50 dark:bg-red-950/20 dark:text-red-100"
      : "border-amber-200/70 bg-amber-50/60 text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/20 dark:text-amber-100";

  const StatusIcon = isClean ? Check : isMajor ? AlertCircle : AlertTriangle;
  const label = isClean
    ? t("notesDiaryCheckGood")
    : t("notesDiaryCheckIssues");

  const summaryRows: Array<{ key: string; label: string; body: string }> = [];
  if (result.spelling?.trim())
    summaryRows.push({ key: "sp", label: t("flashcardSpellingNotes"), body: result.spelling });
  if (result.grammar?.trim())
    summaryRows.push({ key: "gr", label: t("flashcardGrammarNotes"), body: result.grammar });
  if (result.punctuation?.trim())
    summaryRows.push({ key: "pu", label: "Punctuation", body: result.punctuation });
  if (result.word_choice?.trim())
    summaryRows.push({ key: "wc", label: "Word Choice", body: result.word_choice });

  return (
    <div
      className={`mt-3 w-full rounded-lg border px-3 py-2.5 ${containerStyles}`}
      role="status"
    >
      {/* Header */}
      <div className="flex items-center gap-1.5">
        <StatusIcon className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span className="text-[10px] font-bold uppercase tracking-wide opacity-80">
          {label}
        </span>
        {result.corrections.length > 0 && (
          <span className="ml-auto text-[10px] font-semibold opacity-60">
            {result.corrections.length} issue{result.corrections.length !== 1 ? "s" : ""}
          </span>
        )}
      </div>

      <p className="mt-1 text-sm leading-snug font-medium">{result.headline}</p>

      {/* Overall assessment */}
      {result.overall?.trim() && (
        <p className="mt-1.5 text-xs leading-relaxed opacity-80 italic">
          {result.overall}
        </p>
      )}

      {/* Category summaries */}
      {summaryRows.length > 0 && (
        <div className="mt-2 rounded-md border border-current/20 bg-white/55 px-2.5 py-2 dark:bg-black/15 space-y-1">
          {summaryRows.map((row) => (
            <p key={row.key} className="text-xs leading-relaxed text-current/90">
              <span className="font-semibold">{row.label}: </span>
              {row.body}
            </p>
          ))}
        </div>
      )}

      {/* Corrections list */}
      {result.corrections.length > 0 && (
        <div className="mt-2 rounded-md border border-current/20 bg-white/55 px-2.5 py-2 dark:bg-black/15">
          <p className="text-[10px] font-bold uppercase tracking-wide opacity-70 mb-1.5">
            {t("notesDiaryCheckFixes")} ({result.corrections.length})
          </p>
          <ul className="space-y-2">
            {result.corrections.map((c, i) => (
              <li key={`${c.original}-${i}`} className="text-xs leading-relaxed">
                <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wide ${TYPE_COLORS[c.type]}`}
                  >
                    {TYPE_LABELS[c.type]}
                  </span>
                  <span className="line-through opacity-60 font-mono text-[11px]">
                    {c.original}
                  </span>
                  <span className="opacity-50" aria-hidden>→</span>
                  <span className="font-semibold font-mono text-[11px]">{c.corrected}</span>
                </div>
                {c.explanation && (
                  <p className="text-[11px] opacity-75 leading-snug pl-1 border-l-2 border-current/20">
                    {c.explanation}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Apply button */}
      {result.corrections.length > 0 && onApply ? (
        <button
          type="button"
          disabled={applyBusy}
          onClick={onApply}
          className="mt-2.5 w-full rounded-md border border-current/25 bg-white/80 px-3 py-2 text-sm font-semibold transition hover:bg-white disabled:opacity-50 dark:bg-zinc-900/50 dark:hover:bg-zinc-900/80"
        >
          {t("notesDiaryCheckApply")}
        </button>
      ) : null}
    </div>
  );
}
