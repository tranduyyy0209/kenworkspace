"use client";

import type { ReactNode } from "react";
import { Mic } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { cx } from "@/features/call-ken/utils/cx";

export function VocabSpeakingBar({
  phase,
  loading,
  isAgentSpeaking,
  statusText,
  hint,
  error,
  onStart,
  onEnd,
}: {
  phase: "prep" | "live";
  loading: boolean;
  isAgentSpeaking: boolean;
  statusText: string;
  hint?: ReactNode;
  error?: string | null;
  onStart?: () => void;
  onEnd: () => void;
}) {
  const { t } = useI18n();

  if (phase === "prep") {
    return (
      <div className="w-full">
        {hint ? <div className="mb-2">{hint}</div> : null}
        <div className="flex items-center gap-2.5">
          <span
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
              loading ? "animate-pulse bg-amber-400" : "bg-zinc-300"
            }`}
            aria-hidden
          />
          <p
            className="min-w-0 flex-1 text-[11px] leading-snug text-zinc-500 dark:text-zinc-400"
            aria-live="polite"
          >
            {loading ? t("vocabAiTutorConnecting") : t("vocabAiTutorSpeakIdle")}
          </p>
          {onStart ? (
            <button
              type="button"
              disabled={loading}
              onClick={() => onStart()}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-zinc-200/90 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-800 shadow-sm transition hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <Mic
                className="h-3 w-3 text-rose-500 dark:text-rose-400"
                strokeWidth={2.25}
                aria-hidden
              />
              {loading ? t("vocabAiTutorConnecting") : t("vocabAiTutorStart")}
            </button>
          ) : null}
        </div>
        {error ? (
          <p className="mt-1.5 text-[11px] leading-snug text-red-600 dark:text-red-400">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex w-full items-center gap-2 border-t border-zinc-100 pt-2.5 dark:border-zinc-800">
      <span
        className={cx(
          "h-1.5 w-1.5 shrink-0 rounded-full",
          loading
            ? "animate-pulse bg-amber-400"
            : isAgentSpeaking
              ? "animate-pulse bg-rose-500"
              : "bg-emerald-500",
        )}
        aria-hidden
      />
      <p
        className="min-w-0 flex-1 truncate text-[11px] text-zinc-500 dark:text-zinc-400"
        aria-live="polite"
      >
        {statusText}
      </p>
      {!loading ? (
        <button
          type="button"
          onClick={onEnd}
          className="shrink-0 text-[11px] font-medium text-zinc-400 transition hover:text-zinc-700 dark:text-zinc-500 dark:hover:text-zinc-200"
        >
          {t("vocabAiTutorEnd")}
        </button>
      ) : null}
    </div>
  );
}
