"use client";

import { useEffect, useState } from "react";
import { Loader2, Play, RotateCcw, Square } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { DolphinResultLog } from "@/components/dolphin/result-log";
import { useDolphin } from "@/lib/dolphin/context";
import {
  DOLPHIN_TOOL_POOL_BTN_SECONDARY_CLASS,
  DOLPHIN_TOOL_PRIMARY_BTN_CLASS,
  DOLPHIN_TOOL_ROW_CLASS,
  DOLPHIN_TOOL_STACK_CLASS,
} from "@/components/dolphin/shared/field";
import type { BulkCreateFormValues, ProfilePair } from "@/lib/dolphin/types";

function formatPauseBanner(remainingMs: number, reason: string | null): string {
  const seconds = Math.ceil(remainingMs / 1000);
  if (reason && reason.trim().length > 0) {
    return `${reason} — resuming in ${seconds}s.`;
  }
  return `Rate-limited — resuming in ${seconds}s.`;
}

export function RunControls({
  values,
  pairs,
  hideButton = false,
}: {
  values: BulkCreateFormValues;
  pairs: ProfilePair[];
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
  const canRun = isTerminal && pairs.length > 0;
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
    <div className={DOLPHIN_TOOL_STACK_CLASS}>
      {state.status === "failed" && state.errorMessage ? (
        <p className="text-sm font-medium text-rose-700 dark:text-rose-300">
          {t("dolphinBulkCreateFailed")}: {state.errorMessage}
        </p>
      ) : null}

      {!hideButton && !isActive ? (
        <button
          type="button"
          onClick={() => void runBulkCreate(pairs, values)}
          disabled={!canRun}
          className={DOLPHIN_TOOL_PRIMARY_BTN_CLASS}
        >
          {state.status === "running" ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Play className="h-4 w-4" aria-hidden />
          )}
          {t("dolphinBookLesson1Run")}
        </button>
      ) : null}

      {isActive ? (
        <div className={DOLPHIN_TOOL_ROW_CLASS}>
          <button
            type="button"
            disabled
            className={`${DOLPHIN_TOOL_PRIMARY_BTN_CLASS} opacity-70`}
          >
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            {t("dolphinBookLesson1Run")}
          </button>
          <button
            type="button"
            onClick={cancelRun}
            className={DOLPHIN_TOOL_POOL_BTN_SECONDARY_CLASS}
          >
            <Square className="h-4 w-4" aria-hidden />
            Cancel
          </button>
        </div>
      ) : null}

      {showReset ? (
        <button
          type="button"
          onClick={resetResults}
          className={DOLPHIN_TOOL_POOL_BTN_SECONDARY_CLASS}
        >
          <RotateCcw className="h-4 w-4" aria-hidden />
          Reset
        </button>
      ) : null}

      {state.status === "paused" ? (
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-sm text-zinc-700 dark:border-zinc-600 dark:bg-zinc-800/80 dark:text-zinc-200">
          {formatPauseBanner(state.pauseRemainingMs, state.pauseReason)}
        </div>
      ) : null}

      {state.status === "running" && state.pauseReason ? (
        <div className="rounded-xl border border-sky-200 bg-sky-50/90 p-3 text-sm text-sky-950 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-100">
          <p className="font-medium">{state.pauseReason}</p>
          {runElapsedSec > 0 ? (
            <p className="mt-1 text-xs text-sky-800/90 dark:text-sky-200/90">
              {Math.floor(runElapsedSec / 60)}:
              {String(runElapsedSec % 60).padStart(2, "0")}
            </p>
          ) : null}
        </div>
      ) : null}

      {showResultLog ? <DolphinResultLog /> : null}
    </div>
  );
}
