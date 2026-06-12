"use client";

import { ChevronRight, Loader2 } from "lucide-react";

export function ExplanationButton({
  onClick,
  loading = false,
  expanded = false,
  disabled = false,
  label = "Explain more",
}: {
  onClick: () => void;
  loading?: boolean;
  expanded?: boolean;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      aria-expanded={expanded}
      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-zinc-300 bg-white px-2 py-0.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
    >
      {loading ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
      ) : (
        <ChevronRight
          className={`h-3.5 w-3.5 transition-transform ${expanded ? "rotate-90" : ""}`}
          aria-hidden
        />
      )}
      {loading ? "Loading…" : label}
    </button>
  );
}
