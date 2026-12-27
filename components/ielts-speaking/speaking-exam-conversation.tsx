"use client";

import { useState } from "react";
import { Eye, Timer } from "lucide-react";
import { SpeakingParticipantTile } from "@/components/ielts-speaking/speaking-participant-tile";

function formatCountdown(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function SegmentTimerControl({
  sec,
  mode,
  awaitingManualStart,
  onStartTimer,
  startTimerAriaLabel,
  size = "default",
}: {
  sec: number;
  mode: "prep" | "speak";
  awaitingManualStart?: boolean;
  onStartTimer?: () => void;
  startTimerAriaLabel?: string;
  size?: "default" | "compact";
}) {
  const prepStyle =
    "bg-amber-100 text-amber-950 ring-amber-200/80 hover:bg-amber-200/90 dark:bg-amber-950/50 dark:text-amber-100 dark:ring-amber-800/50 dark:hover:bg-amber-950/70";
  const speakStyle =
    "bg-red-50 text-red-800 ring-red-200/80 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-200 dark:ring-red-900/50 dark:hover:bg-red-950/60";
  const style = mode === "prep" ? prepStyle : speakStyle;
  const sizeClass =
    size === "compact"
      ? "gap-1.5 px-3 py-1 text-xs"
      : "gap-2 px-4 py-2 text-xl";

  if (awaitingManualStart && onStartTimer) {
    return (
      <button
        type="button"
        onClick={onStartTimer}
        aria-label={startTimerAriaLabel}
        className={`inline-flex items-center rounded-full font-mono font-bold tabular-nums shadow-sm ring-1 transition ${style} ${sizeClass}`}
      >
        <Timer className={size === "compact" ? "h-3.5 w-3.5 shrink-0 opacity-80" : "h-4 w-4 shrink-0 opacity-80"} aria-hidden />
        {formatCountdown(sec)}
      </button>
    );
  }

  return (
    <div
      className={`inline-flex items-center rounded-full font-mono font-bold tabular-nums shadow-sm ring-1 ${style} ${sizeClass}`}
    >
      <Timer className={size === "compact" ? "h-3.5 w-3.5 shrink-0 opacity-80" : "h-4 w-4 shrink-0 opacity-80"} aria-hidden />
      {formatCountdown(sec)}
    </div>
  );
}

/** Hover / tap to reveal the active question while answering (no text on screen by default). */
export function SpeakingQuestionPeek({
  questionText,
  label,
  hint,
}: {
  questionText: string | null | undefined;
  label: string;
  hint?: string;
}) {
  const [open, setOpen] = useState(false);
  const text = questionText?.trim();
  if (!text) return null;

  return (
    <div
      className="group/peek relative shrink-0"
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-dashed border-zinc-300 bg-zinc-50/90 px-3 py-1.5 text-xs font-medium text-zinc-600 hover:border-zinc-400 hover:bg-white dark:border-zinc-600 dark:bg-zinc-800/80 dark:text-zinc-300 dark:hover:border-zinc-500"
      >
        <Eye className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden />
        <span className="truncate">{label}</span>
      </button>
      <div
        className={`pointer-events-none absolute bottom-full left-0 z-30 mb-2 w-[min(22rem,calc(100vw-3rem))] rounded-xl border border-zinc-200/90 bg-white px-3.5 py-3 text-left text-sm leading-relaxed text-zinc-800 shadow-lg ring-1 ring-zinc-200/60 transition-opacity dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-zinc-700/60 ${
          open ? "opacity-100" : "opacity-0 group-hover/peek:opacity-100"
        }`}
        role="tooltip"
      >
        <p className="whitespace-pre-wrap">{text}</p>
        {hint ? (
          <p className="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400">{hint}</p>
        ) : null}
      </div>
    </div>
  );
}

/** Full mock: who is speaking, and the Part 2 cue card. */
export function SpeakingExamConversation({
  cueCardText,
  examinerActive,
  candidateActive,
  examinerImageSrc,
  examinerLabel,
  candidateLabel,
}: {
  cueCardText: string | null;
  examinerActive: boolean;
  candidateActive: boolean;
  examinerImageSrc: string;
  examinerLabel: string;
  candidateLabel: string;
}) {
  const idle = !examinerActive && !candidateActive;
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-2 overflow-hidden">
      <div className="flex shrink-0 items-center justify-center gap-8 sm:gap-12">
        <SpeakingParticipantTile
          role="examiner"
          label={examinerLabel}
          isSpeaking={examinerActive}
          isActive={idle}
          examinerImageSrc={examinerImageSrc}
        />
        <SpeakingParticipantTile
          role="candidate"
          label={candidateLabel}
          isSpeaking={candidateActive}
          isActive={idle}
        />
      </div>
      {cueCardText ? (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-2xl border border-zinc-200/80 bg-white px-4 py-3 dark:border-zinc-700/80 dark:bg-zinc-900">
          <p className="whitespace-pre-wrap text-[15px] font-medium leading-relaxed text-zinc-800 dark:text-zinc-100">
            {cueCardText}
          </p>
        </div>
      ) : (
        <div className="min-h-0 flex-1" aria-hidden />
      )}
    </div>
  );
}
