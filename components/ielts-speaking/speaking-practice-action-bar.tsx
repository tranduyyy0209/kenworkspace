"use client";

import type { ReactNode } from "react";
import { ArrowRight, Lightbulb, Loader2, Mic, Volume2 } from "lucide-react";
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
  hintsOpen: boolean;
  onToggleHints?: () => void;
  onStartAnswer: () => void;
  onStartTimer: () => void;
  onFinishAnswer: () => void;
  onReplay: () => void;
  startTimerAriaLabel: string;
  t: (key: TranslationKey) => string;
};

export function SpeakingPracticeActionBar({
  phase,
  secondsLeft,
  isPrep,
  awaitingManualStart,
  listening,
  replayingQuestion,
  examinerVoiceOff,
  hintsOpen,
  onToggleHints,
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
      primary = (
        <SegmentTimerControl
          sec={secondsLeft}
          mode={isPrep ? "prep" : "speak"}
          awaitingManualStart
          onStartTimer={onStartTimer}
          startTimerAriaLabel={startTimerAriaLabel}
        />
      );
    } else if (listening || secondsLeft > 0) {
      // The timer keeps its place and counts down while the learner speaks.
      primary = (
        <div className="flex items-center gap-3">
          <SegmentTimerControl sec={secondsLeft} mode={isPrep ? "prep" : "speak"} />
          <button
            type="button"
            onClick={onFinishAnswer}
            className={`${primaryClass} bg-zinc-900 text-white hover:bg-zinc-800 focus-visible:ring-zinc-900/40 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white`}
          >
            {t("speakingExamRunnerFinishAnswer")}
            <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
        </div>
      );
    }
  }

  return (
    <div className="shrink-0 border-t border-zinc-200/90 bg-white/95 px-4 py-3 backdrop-blur-sm dark:border-zinc-700/80 dark:bg-zinc-900/95 sm:px-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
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
          {onToggleHints ? (
            <button
              type="button"
              onClick={onToggleHints}
              aria-pressed={hintsOpen}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium ${
                hintsOpen
                  ? "bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200"
                  : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              }`}
            >
              <Lightbulb className="h-3.5 w-3.5" aria-hidden />
              Hints
            </button>
          ) : null}
        </div>
        {primary ? <div className="shrink-0">{primary}</div> : null}
      </div>
    </div>
  );
}
