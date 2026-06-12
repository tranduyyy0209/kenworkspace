"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import type { ParsedExplanation } from "@/lib/ielts-explanation/types";
import { ExplanationCard } from "./ExplanationCard";

type ExplanationDrawerProps = {
  open: boolean;
  onClose: () => void;
  title?: string;
  data?: ParsedExplanation;
  fallbackAnswer?: string;
  loading?: boolean;
  error?: string | null;
  retryable?: boolean;
  onRetry?: () => void;
  onJumpToEvidence?: (quotes: string[], questionNumber?: number) => void;
  reviewedKey?: string;
};

export function ExplanationDrawer({
  open,
  onClose,
  title = "Answer explanation",
  data,
  fallbackAnswer,
  loading = false,
  error = null,
  retryable = false,
  onRetry,
  onJumpToEvidence,
  reviewedKey,
}: ExplanationDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[80] md:hidden">
      <button
        type="button"
        aria-label="Close explanation"
        className="absolute inset-0 cursor-pointer bg-black/40"
        onClick={onClose}
      />
      <div className="absolute inset-x-0 bottom-0 max-h-[85vh] overflow-hidden rounded-t-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
        <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-3 dark:border-zinc-800">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-3 pb-4 pt-1">
          {data ? (
            <ExplanationCard
              data={data}
              fallbackAnswer={fallbackAnswer}
              loading={loading}
              error={error}
              retryable={retryable}
              onRetry={onRetry}
              onJumpToEvidence={onJumpToEvidence}
              reviewedKey={reviewedKey}
              className="mt-1 border-0 shadow-none"
            />
          ) : (
            <ExplanationCard
              data={{ raw: "" }}
              fallbackAnswer={fallbackAnswer}
              loading={loading}
              error={error}
              retryable={retryable}
              onRetry={onRetry}
              className="mt-1 border-0 shadow-none"
            />
          )}
        </div>
      </div>
    </div>
  );
}
