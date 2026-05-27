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
  idleLabel,
  startLabel,
  startIconOnly,
  minimal,
  error,
  onStart,
  onEnd,
}: {
  phase: "prep" | "live";
  loading: boolean;
  isAgentSpeaking: boolean;
  statusText: string;
  hint?: ReactNode;
  /** Overrides default idle copy (e.g. Daily News article tutor). */
  idleLabel?: string;
  startLabel?: string;
  /** Mic-only control (Daily News floating Call AI). */
  startIconOnly?: boolean;
  /** Mic + status dot only — no caption row (Daily News voice chip). */
  minimal?: boolean;
  error?: string | null;
  onStart?: () => void;
  onEnd: () => void;
}) {
  const { t } = useI18n();
  const idleText = idleLabel?.trim() || t("vocabAiTutorSpeakIdle");
  const startText = startLabel?.trim() || t("vocabAiTutorStart");

  if (phase === "prep") {
    if (minimal) {
      return (
        <div className="flex items-center">
          {onStart ? (
            <button
              type="button"
              disabled={loading}
              onClick={() => onStart()}
              aria-label={
                loading
                  ? t("vocabAiTutorConnecting")
                  : error
                    ? error
                    : startText
              }
              title={
                loading
                  ? t("vocabAiTutorConnecting")
                  : error
                    ? error
                    : startText
              }
              className={`inline-flex h-8 w-8 items-center justify-center rounded-full bg-zinc-900 text-white shadow-sm transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white ${
                error ? "ring-2 ring-red-500/70 ring-offset-2 ring-offset-white dark:ring-offset-zinc-900" : ""
              }`}
            >
              <Mic className="h-4 w-4" strokeWidth={2.25} aria-hidden />
            </button>
          ) : null}
          {error ? (
            <p className="sr-only" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      );
    }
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
            {loading ? t("vocabAiTutorConnecting") : idleText}
          </p>
          {onStart ? (
            <button
              type="button"
              disabled={loading}
              onClick={() => onStart()}
              aria-label={startText}
              title={startText}
              className={
                startIconOnly
                  ? "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-zinc-200/90 bg-white text-zinc-800 shadow-sm transition hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  : "inline-flex shrink-0 items-center gap-1 rounded-full border border-zinc-200/90 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-800 shadow-sm transition hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              }
            >
              <Mic
                className="h-3.5 w-3.5 text-rose-500 dark:text-rose-400"
                strokeWidth={2.25}
                aria-hidden
              />
              {startIconOnly ? (
                <span className="sr-only">
                  {loading ? t("vocabAiTutorConnecting") : startText}
                </span>
              ) : loading ? (
                t("vocabAiTutorConnecting")
              ) : (
                startText
              )}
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

  if (minimal) {
    return (
      <div className="flex items-center gap-1.5">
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
        <p className="sr-only" aria-live="polite">
          {statusText}
        </p>
        {!loading ? (
          <button
            type="button"
            onClick={onEnd}
            className="rounded px-1 text-[10px] font-medium text-zinc-500 transition hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
          >
            {t("vocabAiTutorEnd")}
          </button>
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
