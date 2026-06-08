"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  Circle,
  Loader2,
  Play,
  RotateCcw,
  Square,
} from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { DolphinResultLog } from "@/components/dolphin/result-log";
import { useDolphin } from "@/lib/dolphin/context";
import type { BulkPreflightStep } from "@/lib/dolphin/bulk-create-preflight";
import type {
  BulkCreateFormValues,
  NameParseError,
  ProfilePair,
  ProxyParseError,
} from "@/lib/dolphin/types";

function formatPauseBanner(remainingMs: number, reason: string | null): string {
  const seconds = Math.ceil(remainingMs / 1000);
  if (reason && reason.trim().length > 0) {
    return `${reason} — resuming in ${seconds}s.`;
  }
  return `Rate-limited — resuming in ${seconds}s.`;
}

function StepIcon({ status }: { status: BulkPreflightStep["status"] }) {
  if (status === "ok") {
    return (
      <Check
        className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
        strokeWidth={2.5}
        aria-hidden
      />
    );
  }
  if (status === "error") {
    return (
      <AlertCircle
        className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400"
        aria-hidden
      />
    );
  }
  return (
    <Circle
      className="h-4 w-4 shrink-0 text-amber-500 dark:text-amber-400"
      aria-hidden
    />
  );
}

function PreflightChecklist({
  steps,
  ready,
  readyLabel,
  blockedLabel,
}: {
  steps: BulkPreflightStep[];
  ready: boolean;
  readyLabel: string;
  blockedLabel: string;
}) {
  if (steps.length === 0) return null;

  return (
    <div
      className={
        ready
          ? "rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2.5 dark:border-emerald-900/50 dark:bg-emerald-950/30"
          : "rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 dark:border-zinc-700 dark:bg-zinc-900/50"
      }
    >
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
        {ready ? readyLabel : blockedLabel}
      </p>
      <ul className="space-y-1.5">
        {steps.map((step) => (
          <li key={step.id} className="flex items-start gap-2 text-sm">
            <StepIcon status={step.status} />
            <span className="min-w-0 flex-1">
              <span
                className={
                  step.status === "error"
                    ? "font-medium text-rose-800 dark:text-rose-200"
                    : step.status === "pending"
                      ? "font-medium text-amber-900 dark:text-amber-100"
                      : "font-medium text-zinc-800 dark:text-zinc-200"
                }
              >
                {step.label}
              </span>
              {step.hint ? (
                <span className="ml-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                  — {step.hint}
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function RunControls({
  values,
  pairs,
  proxyErrors,
  nameErrors,
  preflightError,
  preflightSteps,
  hideButton = false,
}: {
  values: BulkCreateFormValues;
  pairs: ProfilePair[];
  proxyErrors: ProxyParseError[];
  nameErrors: NameParseError[];
  preflightError: string | null;
  preflightSteps: BulkPreflightStep[];
  hideButton?: boolean;
}) {
  const { t } = useI18n();
  const { state, runBulkCreate, cancelRun, resetResults } = useDolphin();

  const isActive = state.status === "running" || state.status === "paused";
  const isTerminal =
    state.status === "idle" ||
    state.status === "done" ||
    state.status === "cancelled" ||
    state.status === "failed";
  const canRun = isTerminal && pairs.length > 0 && preflightError === null;
  const showReset = isTerminal && state.results.length > 0;
  const showResultLog = isActive || showReset;

  const [runElapsedSec, setRunElapsedSec] = useState(0);
  useEffect(() => {
    if (!isActive) {
      setRunElapsedSec(0);
      return;
    }
    const startedAt = Date.now();
    const tick = () =>
      setRunElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [isActive]);

  return (
    <div className="space-y-3">
      <PreflightChecklist
        steps={preflightSteps}
        ready={canRun}
        readyLabel={t("dolphinBulkPreflightReady")}
        blockedLabel={t("dolphinBulkPreflightBlocked")}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          {!canRun && preflightError && !isActive ? (
            <p className="text-sm font-medium text-rose-700 dark:text-rose-300">
              {t("dolphinBulkCreateBlocked")} {preflightError}
            </p>
          ) : state.status === "failed" && state.errorMessage ? (
            <p className="text-sm font-medium text-rose-700 dark:text-rose-300">
              {t("dolphinBulkCreateFailed")}: {state.errorMessage}
            </p>
          ) : canRun ? (
            <p className="text-sm text-emerald-700 dark:text-emerald-300">
              {t("dolphinBulkCreateReady")}
            </p>
          ) : pairs.length === 0 && !preflightError ? (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {t("dolphinBulkCreateNeedPairs")}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {!hideButton && (
            <button
              type="button"
              onClick={() => void runBulkCreate(pairs, values)}
              disabled={!canRun}
              title={!canRun && preflightError ? preflightError : undefined}
              className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-zinc-800 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
            >
              {state.status === "running" ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Play className="h-4 w-4" aria-hidden />
              )}
              {values.useExistingProfiles
                ? `Open+login ${pairs.length} profile${pairs.length === 1 ? "" : "s"}`
                : `Create ${pairs.length} profile${pairs.length === 1 ? "" : "s"}`}
            </button>
          )}
          {isActive ? (
            <button
              type="button"
              onClick={cancelRun}
              className="inline-flex items-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-700 shadow-sm transition hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <Square className="h-4 w-4" aria-hidden />
              Cancel
            </button>
          ) : null}
          {showReset ? (
            <button
              type="button"
              onClick={resetResults}
              className="inline-flex items-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-700 shadow-sm transition hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <RotateCcw className="h-4 w-4" aria-hidden />
              Reset
            </button>
          ) : null}
        </div>
      </div>

      {state.status === "paused" ? (
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-sm text-zinc-700 dark:border-zinc-600 dark:bg-zinc-800/80 dark:text-zinc-200">
          {formatPauseBanner(state.pauseRemainingMs, state.pauseReason)}
        </div>
      ) : null}

      {state.status === "running" && state.pauseReason ? (
        <div className="rounded-xl border border-sky-200 bg-sky-50/90 p-3 text-sm text-sky-950 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-100">
          <p className="font-medium">{state.pauseReason}</p>
          <p className="mt-1 text-xs text-sky-800/90 dark:text-sky-200/90">
            {t("dolphinBulkCreateRunningHint")}{" "}
            {runElapsedSec > 0
              ? `(${Math.floor(runElapsedSec / 60)}:${String(runElapsedSec % 60).padStart(2, "0")})`
              : null}
          </p>
        </div>
      ) : null}

      {showResultLog ? (
        <DolphinResultLog />
      ) : null}

      {nameErrors.length > 0 ? (
        <details className="rounded-lg border border-zinc-200 bg-zinc-50 p-2 text-xs dark:border-zinc-700 dark:bg-zinc-900/40">
          <summary className="cursor-pointer text-zinc-600 dark:text-zinc-400">
            {nameErrors.length} name parse error
            {nameErrors.length === 1 ? "" : "s"}
          </summary>
          <ul className="mt-2 space-y-1 text-zinc-600 dark:text-zinc-400">
            {nameErrors.slice(0, 10).map((e, i) => (
              <li key={i}>
                Names line {e.line}: {e.reason}
              </li>
            ))}
            {nameErrors.length > 10 ? (
              <li>…and {nameErrors.length - 10} more</li>
            ) : null}
          </ul>
        </details>
      ) : null}

      {proxyErrors.length > 0 ? (
        <details className="rounded-lg border border-zinc-200 bg-zinc-50 p-2 text-xs dark:border-zinc-700 dark:bg-zinc-900/40">
          <summary className="cursor-pointer text-zinc-600 dark:text-zinc-400">
            {proxyErrors.length} proxy parse error
            {proxyErrors.length === 1 ? "" : "s"}
          </summary>
          <ul className="mt-2 space-y-1 text-zinc-600 dark:text-zinc-400">
            {proxyErrors.slice(0, 10).map((e, i) => (
              <li key={i}>
                Proxies line {e.line}: {e.reason}
              </li>
            ))}
            {proxyErrors.length > 10 ? (
              <li>…and {proxyErrors.length - 10} more</li>
            ) : null}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
