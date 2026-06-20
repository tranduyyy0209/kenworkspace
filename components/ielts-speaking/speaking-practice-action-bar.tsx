"use client";

import type { ReactNode } from "react";
import { ArrowRight, Loader2, Mic, Timer, Volume2 } from "lucide-react";
import { SegmentTimerControl } from "@/components/ielts-speaking/speaking-exam-conversation";
import type { SpeakingExamPhase } from "@/lib/ielts-speaking-exam-machine";
import type { TranslationKey } from "@/lib/i18n";

type Props = {
  phase: SpeakingExamPhase;
  secondsLeft: number;
  isPrep: boolean;
  awaitingManualStart: boolean;
  listening: boolean;
  replayingQuestion: boolean;
  examinerVoiceOff: boolean;
  onStartAnswer: () => void;
  onStartTimer: () => void;
  onFinishAnswer: () => void;
  onReplay: () => void;
  startTimerAriaLabel: string;
  t: (key: TranslationKey) => string;
};

function formatCountdown(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function SpeakingPracticeActionBar({
  phase,
  secondsLeft,
  isPrep,
  awaitingManualStart,
  listening,
  replayingQuestion,
  examinerVoiceOff,
  onStartAnswer,
  onStartTimer,
  onFinishAnswer,
  onReplay,
  startTimerAriaLabel,
  t,
}: Props) {
  const primaryClass =
    "inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold shadow-sm transition focus-visible:outline-none focus-visible:ring-2";

  let primary: ReactNode = null;
  let status: ReactNode = null;

  if (phase === "examiner") {
    primary = (
      <button
        type="button"
        onClick={onStartAnswer}
        className={`${primaryClass} bg-sky-600 text-white hover:bg-sky-700 focus-visible:ring-sky-500/50 dark:bg-sky-500 dark:hover:bg-sky-400`}
      >
        <Mic className="h-4 w-4" strokeWidth={2.5} aria-hidden />
        {t("speakingPracticeStartAnswer")}
      </button>
    );
  } else if (phase === "segment") {
    if (awaitingManualStart && secondsLeft > 0) {
      status = (
        <span className="text-sm text-zinc-500 dark:text-zinc-400">
          {t("speakingExamRunnerTapTimerWhenReady")}
        </span>
      );
      primary = (
        <SegmentTimerControl
          sec={secondsLeft}
          mode={isPrep ? "prep" : "speak"}
          awaitingManualStart
          onStartTimer={onStartTimer}
          startTimerAriaLabel={startTimerAriaLabel}
        />
      );
    } else if (listening) {
      status = (
        <span className="inline-flex items-center gap-2 text-sm font-medium text-red-700 dark:text-red-300">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
          </span>
          {t("speakingExamRunnerListening")}
        </span>
      );
      primary = (
        <button
          type="button"
          onClick={onFinishAnswer}
          className={`${primaryClass} bg-zinc-900 text-white hover:bg-zinc-800 focus-visible:ring-zinc-900/40 dark:bg-zinc-100 dark:text-zinc-900`}
        >
          {t("speakingExamRunnerFinishAnswer")}
          <ArrowRight className="h-4 w-4" aria-hidden />
        </button>
      );
    } else if (secondsLeft > 0) {
      status = (
        <span className="inline-flex items-center gap-2 font-mono text-sm font-semibold tabular-nums text-zinc-700 dark:text-zinc-200">
          <Timer className="h-4 w-4 opacity-70" aria-hidden />
          {formatCountdown(secondsLeft)}
        </span>
      );
      primary = (
        <button
          type="button"
          onClick={onFinishAnswer}
          className={`${primaryClass} bg-zinc-900 text-white hover:bg-zinc-800 focus-visible:ring-zinc-900/40 dark:bg-zinc-100 dark:text-zinc-900`}
        >
          {t("speakingExamRunnerFinishAnswer")}
          <ArrowRight className="h-4 w-4" aria-hidden />
        </button>
      );
    }
  }

  return (
    <div className="shrink-0 border-t border-zinc-200/90 bg-white/95 px-4 py-3 backdrop-blur-sm dark:border-zinc-700/80 dark:bg-zinc-900/95 sm:px-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {status}
          {!examinerVoiceOff &&
          (phase === "examiner" || phase === "segment") ? (
            <button
              type="button"
              disabled={replayingQuestion}
              onClick={onReplay}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              {replayingQuestion ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
              {t("speakingExamRunnerReplayQuestion")}
            </button>
          ) : null}
        </div>
        {primary ? <div className="shrink-0">{primary}</div> : null}
      </div>
    </div>
  );
}
