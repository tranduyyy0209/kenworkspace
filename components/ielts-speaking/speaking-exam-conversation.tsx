"use client";

import { useState } from "react";
import { Headphones, Eye, Mic, Timer } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import type { ExamSegment } from "@/lib/ielts-speaking-exam-segments";
import {
  examinerDisplayForSegment,
  type ExaminerSegmentOptions,
} from "@/lib/ielts-speaking-examiner-tts";
import {
  formatPart2CueCardText,
  parsePart2Cue,
} from "@/lib/ielts-speaking-exam-segments";
import type { TranslationKey } from "@/lib/i18n";
import { SpeakingParticipantTile } from "@/components/ielts-speaking/speaking-participant-tile";

export type ExamConvoTurn = {
  id: string;
  role: "examiner" | "candidate";
  text: string;
  /** Part 1/3 examiner — question heard, not shown until peek. */
  audioOnly?: boolean;
  /** Full question text revealed on hover / tap when audioOnly. */
  peekText?: string;
};

function TypingDots() {
  return (
    <span className="inline-flex items-center gap-1" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="inline-block h-1.5 w-1.5 animate-bounce rounded-full bg-zinc-400/90"
          style={{ animationDelay: `${i * 0.15}s` }}
        />
      ))}
    </span>
  );
}

function ConvoBubble({
  role,
  children,
  live,
  showRoleLabel,
  examinerLabel,
  candidateLabel,
}: {
  role: "examiner" | "candidate";
  children: React.ReactNode;
  live?: boolean;
  showRoleLabel?: boolean;
  examinerLabel?: string;
  candidateLabel?: string;
}) {
  const isExaminer = role === "examiner";
  const roleLabel = isExaminer ? examinerLabel : candidateLabel;
  return (
    <div
      className={`flex w-full max-w-[92%] flex-col ${isExaminer ? "items-start" : "ml-auto items-end"}`}
    >
      {showRoleLabel && roleLabel ? (
        <p className="mb-1 px-1 text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400 dark:text-zinc-500">
          {roleLabel}
        </p>
      ) : null}
      <div
        className={`rounded-2xl px-4 py-3 text-[15px] leading-relaxed shadow-sm transition-all duration-300 ${
          isExaminer
            ? live
              ? "rounded-tl-md border border-sky-200/80 bg-sky-50/90 text-zinc-900 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-zinc-100"
              : "rounded-tl-md border border-zinc-200/70 bg-white text-zinc-800 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
            : live
              ? "rounded-tr-md border border-emerald-200/80 bg-emerald-50/80 text-zinc-900 dark:border-emerald-900/40 dark:bg-emerald-950/25 dark:text-zinc-100"
              : "rounded-tr-md border border-zinc-200/70 bg-zinc-50 text-zinc-700 dark:border-zinc-600 dark:bg-zinc-800/80 dark:text-zinc-200"
        }`}
      >
        {children}
      </div>
    </div>
  );
}

export function examinerConvoText(
  seg: ExamSegment,
  segments: ExamSegment[],
  segmentIndex: number,
  t: (key: TranslationKey) => string,
  opts?: ExaminerSegmentOptions,
): { text: string; audioOnly: boolean; peekText?: string } {
  const display = examinerDisplayForSegment(seg, segments, segmentIndex, opts);
  if (display.showCueCard) {
    const cue = parsePart2Cue(seg.question.text);
    return { text: formatPart2CueCardText(cue), audioOnly: false };
  }
  if (display.text) {
    return { text: display.text, audioOnly: false };
  }
  if (seg.kind === "part1" || seg.kind === "part3") {
    return {
      text: t("speakingExamRunnerConvoQuestionHeard"),
      audioOnly: true,
      peekText: seg.question.text,
    };
  }
  return { text: seg.question.text, audioOnly: false };
}

function PeekableTurnContent({
  turn,
}: {
  turn: ExamConvoTurn;
}) {
  const [open, setOpen] = useState(false);
  const peek = turn.peekText?.trim();

  if (!turn.audioOnly) {
    return <p className="whitespace-pre-wrap">{turn.text}</p>;
  }

  if (!peek) {
    return (
      <span className="italic text-zinc-500 dark:text-zinc-400">{turn.text}</span>
    );
  }

  return (
    <div
      className="group/peek relative"
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        className="inline-flex items-center gap-1.5 italic text-zinc-500 underline decoration-dotted underline-offset-2 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <Eye className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden />
        {turn.text}
      </button>
      <div
        className={`pointer-events-none absolute bottom-full left-0 z-20 mb-2 w-[min(20rem,calc(100vw-4rem))] rounded-xl border border-zinc-200/90 bg-white px-3 py-2.5 text-left text-sm not-italic leading-relaxed text-zinc-800 shadow-lg ring-1 ring-zinc-200/60 transition-opacity dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-zinc-700/60 ${
          open ? "opacity-100" : "opacity-0 group-hover/peek:opacity-100"
        }`}
        role="tooltip"
      >
        <p className="whitespace-pre-wrap">{peek}</p>
      </div>
    </div>
  );
}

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

export function SpeakingExamConversation({
  turns,
  showHistory = false,
  contentMode = "conversation",
  liveExaminerText,
  liveExaminerActive,
  liveCandidateText,
  liveCandidateActive,
  liveCandidateEmptyHint,
  pauseHint,
  persistentCueCardText,
  examinerImageSrc,
  examinerLabel,
  candidateLabel,
  variant = "default",
  countdownSec,
  countdownMode,
}: {
  turns: ExamConvoTurn[];
  /** When false, only the current live exchange is shown (one question at a time). */
  showHistory?: boolean;
  /** Full mock: panel shows Part 2 cue card only — no question/intro transcript dump. */
  contentMode?: "conversation" | "cueCardOnly";
  liveExaminerText?: string | null;
  liveExaminerActive?: boolean;
  liveCandidateText?: string;
  liveCandidateActive?: boolean;
  liveCandidateEmptyHint?: string;
  pauseHint?: string | null;
  /** Part 2 practice — cue card stays visible while preparing / speaking. */
  persistentCueCardText?: string | null;
  examinerImageSrc: string;
  examinerLabel: string;
  candidateLabel: string;
  /** Learning practice — chat transcript without avatars. */
  variant?: "default" | "practiceChat";
  /** Visible countdown during prep or answer. */
  countdownSec?: number;
  countdownMode?: "prep" | "speak";
}) {
  const { t } = useI18n();
  const cueCardOnly = contentMode === "cueCardOnly";
  const chatLabels = variant === "practiceChat";
  const bubbleProps = chatLabels
    ? { showRoleLabel: true, examinerLabel, candidateLabel }
    : {};

  const statusLine =
    variant === "practiceChat"
      ? liveExaminerActive
        ? "examiner"
        : liveCandidateActive
          ? "candidate"
          : pauseHint
            ? "pause"
            : null
      : null;

  const panelBody = cueCardOnly ? (
    persistentCueCardText ? (
      <ConvoBubble role="examiner" {...bubbleProps}>
        <p className="whitespace-pre-wrap font-medium">{persistentCueCardText}</p>
      </ConvoBubble>
    ) : null
  ) : (
    <>
      {persistentCueCardText ? (
        <ConvoBubble role="examiner" {...bubbleProps}>
          <p className="whitespace-pre-wrap font-medium">{persistentCueCardText}</p>
        </ConvoBubble>
      ) : null}

      {showHistory
        ? turns.map((turn) => (
            <ConvoBubble key={turn.id} role={turn.role} {...bubbleProps}>
              <PeekableTurnContent turn={turn} />
            </ConvoBubble>
          ))
        : null}

      {liveExaminerActive ? (
        <ConvoBubble role="examiner" live {...bubbleProps}>
          {liveExaminerText ? (
            <p className="whitespace-pre-wrap">{liveExaminerText}</p>
          ) : (
            <p className="flex items-center gap-2 text-zinc-600 dark:text-zinc-300">
              <TypingDots />
              <span className="text-xs italic opacity-80">…</span>
            </p>
          )}
        </ConvoBubble>
      ) : null}

      {liveCandidateActive ? (
        <ConvoBubble role="candidate" live {...bubbleProps}>
          {liveCandidateText?.trim() ? (
            <p className="whitespace-pre-wrap">{liveCandidateText}</p>
          ) : (
            <p className="italic text-zinc-500 dark:text-zinc-400">
              {liveCandidateEmptyHint}
            </p>
          )}
        </ConvoBubble>
      ) : null}

      {pauseHint ? (
        <p className="py-2 text-center text-xs text-zinc-400 dark:text-zinc-500">
          {pauseHint}
        </p>
      ) : null}
    </>
  );

  const showPanel =
    !cueCardOnly || Boolean(persistentCueCardText?.trim());

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-2 overflow-hidden">
      {variant === "practiceChat" ? (
        <div className="flex shrink-0 items-center gap-2.5 rounded-lg border border-zinc-200/80 bg-white px-3 py-2 dark:border-zinc-700/80 dark:bg-zinc-900/50">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900">
            {statusLine === "candidate" ? (
              <Mic className="h-4 w-4" strokeWidth={2} aria-hidden />
            ) : (
              <Headphones className="h-4 w-4" strokeWidth={2} aria-hidden />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-200">
              {statusLine === "examiner"
                ? t("speakingPracticeExaminerSpeaking")
                : statusLine === "candidate"
                  ? liveCandidateEmptyHint ?? t("speakingPracticeWaitingAnswer")
                  : statusLine === "pause"
                    ? pauseHint
                    : t("speakingPracticeWaitingExaminer")}
            </p>
            {countdownSec != null && countdownSec > 0 && countdownMode ? (
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                {countdownMode === "prep" ? "Preparation" : "Answer"} ·{" "}
                {formatCountdown(countdownSec)}
              </p>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="flex shrink-0 items-center justify-center gap-8 sm:gap-12">
          <SpeakingParticipantTile
            role="examiner"
            label={examinerLabel}
            isSpeaking={Boolean(liveExaminerActive)}
            isActive={!liveExaminerActive && !liveCandidateActive}
            examinerImageSrc={examinerImageSrc}
          />
          <SpeakingParticipantTile
            role="candidate"
            label={candidateLabel}
            isSpeaking={Boolean(liveCandidateActive)}
            isActive={!liveExaminerActive && !liveCandidateActive}
          />
        </div>
      )}

      {showPanel ? (
        <div
          className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${
            variant === "practiceChat"
              ? "px-1 py-2 sm:px-2"
              : "rounded-2xl border border-zinc-200/80 bg-gradient-to-b from-zinc-50/80 to-white px-3 py-3 shadow-inner dark:border-zinc-700/80 dark:from-zinc-900/80 dark:to-zinc-900 sm:px-4"
          }`}
        >
          <div className={`flex flex-col pb-1 ${variant === "practiceChat" ? "gap-3" : "gap-2.5"}`}>
            {panelBody}
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1" aria-hidden />
      )}
    </div>
  );
}
