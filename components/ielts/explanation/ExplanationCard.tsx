"use client";

import {
  AlertCircle,
  Check,
  Copy,
  Loader2,
  MapPin,
  RotateCcw,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { ParsedExplanation } from "@/lib/ielts-explanation/types";
import { explanationToPlainText } from "@/lib/ielts-explanation/parse-explanation";
import {
  ExplanationAnswerBadge,
  ExplanationSection,
  ExplanationTextWithQuotes,
} from "./ExplanationSection";

type ExplanationCardProps = {
  data: ParsedExplanation;
  fallbackAnswer?: string;
  loading?: boolean;
  error?: string | null;
  retryable?: boolean;
  onRetry?: () => void;
  onJumpToEvidence?: (quotes: string[], questionNumber?: number) => void;
  reviewedKey?: string;
  className?: string;
};

export function ExplanationCard({
  data,
  fallbackAnswer,
  loading = false,
  error = null,
  retryable = false,
  onRetry,
  onJumpToEvidence,
  reviewedKey,
  className = "",
}: ExplanationCardProps) {
  const [copied, setCopied] = useState(false);
  const [reviewed, setReviewed] = useState(false);

  const answer = data.answer ?? fallbackAnswer;
  const quotes = useMemo(() => {
    if (data.evidenceQuotes?.length) return data.evidenceQuotes;
    if (data.evidenceText?.trim()) return [data.evidenceText.trim()];
    if (data.passageExplanation?.trim()) return [data.passageExplanation.trim()];
    return [] as string[];
  }, [data.evidenceQuotes, data.evidenceText, data.passageExplanation]);

  useEffect(() => {
    if (!reviewedKey) return;
    setReviewed(localStorage.getItem(reviewedKey) === "1");
  }, [reviewedKey]);

  const handleCopy = async () => {
    const text = explanationToPlainText({ ...data, answer });
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* ignore */
    }
  };

  const handleMarkReviewed = () => {
    if (!reviewedKey) return;
    const next = !reviewed;
    setReviewed(next);
    if (next) localStorage.setItem(reviewedKey, "1");
    else localStorage.removeItem(reviewedKey);
  };

  if (loading) {
    return (
      <div
        className={`ielts-explanation-card mt-2 rounded-xl border border-zinc-200/90 bg-zinc-50/80 p-3 dark:border-zinc-700 dark:bg-zinc-900/50 ${className}`}
      >
        <div className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          Loading explanation…
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div
        className={`ielts-explanation-card mt-2 rounded-xl border border-rose-200 bg-rose-50/70 p-3 dark:border-rose-900/60 dark:bg-rose-950/20 ${className}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2 text-sm text-rose-800 dark:text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>{error}</span>
          </div>
          {retryable && onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-rose-300 bg-white px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:bg-zinc-900 dark:text-rose-200 dark:hover:bg-rose-950/30"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              Retry
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  const hasStructured =
    data.passageExplanation ||
    data.answerExplanation ||
    data.reasonForCorrectness ||
    data.whyOthersWrong;

  return (
    <div
      className={`ielts-explanation-card mt-2 overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-sm transition-[max-height,opacity] duration-200 ease-out dark:border-zinc-700 dark:bg-zinc-900/70 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 px-3 py-2 dark:border-zinc-800">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
            Answer explanation
          </span>
          <ExplanationAnswerBadge answer={answer} />
          {reviewed ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
              <Check className="h-3 w-3" aria-hidden />
              Reviewed
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-1">
          {quotes.length > 0 && onJumpToEvidence ? (
            <button
              type="button"
              onClick={() =>
                onJumpToEvidence(quotes, data.questionNumber ?? undefined)
              }
              className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/30"
            >
              <MapPin className="h-3.5 w-3.5" aria-hidden />
              Jump to evidence
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden />
            {copied ? "Copied" : "Copy"}
          </button>
          {reviewedKey ? (
            <button
              type="button"
              onClick={handleMarkReviewed}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              {reviewed ? "Unmark" : "Mark reviewed"}
            </button>
          ) : null}
        </div>
      </div>

      <div className="space-y-4 px-3 py-3 animate-in fade-in slide-in-from-top-1 duration-200">
          {data.answerExplanation ? (
            <ExplanationSection kind="answer">
              <ExplanationTextWithQuotes text={data.answerExplanation} />
            </ExplanationSection>
          ) : null}

          {data.passageExplanation ? (
            <ExplanationSection kind="evidence">
              <ExplanationTextWithQuotes text={data.passageExplanation} />
            </ExplanationSection>
          ) : null}

          {data.reasonForCorrectness ? (
            <ExplanationSection kind="reason">
              <ExplanationTextWithQuotes text={data.reasonForCorrectness} />
            </ExplanationSection>
          ) : null}

          {data.whyOthersWrong ? (
            <ExplanationSection kind="wrong">
              <ExplanationTextWithQuotes text={data.whyOthersWrong} />
            </ExplanationSection>
          ) : null}

          {!hasStructured && data.raw ? (
            <ExplanationSection kind="reason" title="Explanation">
              <ExplanationTextWithQuotes text={data.raw} />
            </ExplanationSection>
          ) : null}
      </div>
    </div>
  );
}
