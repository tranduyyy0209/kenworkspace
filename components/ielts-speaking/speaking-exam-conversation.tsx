"use client";

import type { ExamSegment } from "@/lib/ielts-speaking-exam-segments";
import { examinerDisplayForSegment } from "@/lib/ielts-speaking-examiner-tts";
import { parsePart2Cue } from "@/lib/ielts-speaking-exam-segments";
import type { TranslationKey } from "@/lib/i18n";
import { SpeakingParticipantTile } from "@/components/ielts-speaking/speaking-participant-tile";

export type ExamConvoTurn = {
  id: string;
  role: "examiner" | "candidate";
  text: string;
  /** Part 1/3 examiner — question heard, not shown. */
  audioOnly?: boolean;
};

function TypingDots() {
  return (
    <span className="inline-flex items-center gap-1" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="inline-block h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-500/80"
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
}: {
  role: "examiner" | "candidate";
  children: React.ReactNode;
  live?: boolean;
}) {
  const isExaminer = role === "examiner";
  return (
    <div
      className={`flex max-w-[88%] ${isExaminer ? "justify-start" : "ml-auto justify-end"}`}
    >
      <div
        className={`rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm transition-all duration-300 ${
          isExaminer
            ? live
              ? "rounded-tl-md border border-emerald-200/80 bg-emerald-50/90 text-emerald-950 dark:border-emerald-800/50 dark:bg-emerald-950/40 dark:text-emerald-100"
              : "rounded-tl-md border border-zinc-200/90 bg-white text-zinc-800 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
            : live
              ? "rounded-tr-md border border-amber-200/90 bg-amber-50/95 text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/35 dark:text-amber-100"
              : "rounded-tr-md border border-zinc-200/90 bg-zinc-50 text-zinc-700 dark:border-zinc-600 dark:bg-zinc-800/80 dark:text-zinc-200"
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
): { text: string; audioOnly: boolean } {
  const display = examinerDisplayForSegment(seg, segments, segmentIndex);
  if (display.showCueCard) {
    const cue = parsePart2Cue(seg.question.text);
    const bullets =
      cue.points.length > 0
        ? `\n\n${cue.points.map((p) => `· ${p}`).join("\n")}`
        : "";
    return { text: `${cue.question}${bullets}`, audioOnly: false };
  }
  if (display.text) {
    return { text: display.text, audioOnly: false };
  }
  if (seg.kind === "part1" || seg.kind === "part3") {
    return { text: t("speakingExamRunnerConvoQuestionHeard"), audioOnly: true };
  }
  return { text: seg.question.text, audioOnly: false };
}

export function SpeakingExamConversation({
  turns,
  showHistory = false,
  liveExaminerText,
  liveExaminerActive,
  liveCandidateText,
  liveCandidateActive,
  liveCandidateEmptyHint,
  pauseHint,
  examinerImageSrc,
  examinerLabel,
  candidateLabel,
}: {
  turns: ExamConvoTurn[];
  /** When false, only the current live exchange is shown (one question at a time). */
  showHistory?: boolean;
  liveExaminerText?: string | null;
  liveExaminerActive?: boolean;
  liveCandidateText?: string;
  liveCandidateActive?: boolean;
  liveCandidateEmptyHint?: string;
  pauseHint?: string | null;
  examinerImageSrc: string;
  examinerLabel: string;
  candidateLabel: string;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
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

      <div className="min-h-0 flex-1 overflow-y-auto rounded-2xl border border-zinc-200/80 bg-gradient-to-b from-zinc-50/80 to-white px-3 py-4 shadow-inner dark:border-zinc-700/80 dark:from-zinc-900/80 dark:to-zinc-900 sm:px-4">
        <div className="flex flex-col gap-3">
          {showHistory
            ? turns.map((turn) => (
                <ConvoBubble key={turn.id} role={turn.role}>
                  {turn.audioOnly ? (
                    <span className="italic text-zinc-500 dark:text-zinc-400">
                      {turn.text}
                    </span>
                  ) : (
                    <p className="whitespace-pre-wrap">{turn.text}</p>
                  )}
                </ConvoBubble>
              ))
            : null}

          {liveExaminerActive ? (
            <ConvoBubble role="examiner" live>
              {liveExaminerText ? (
                <p className="whitespace-pre-wrap">{liveExaminerText}</p>
              ) : (
                <p className="flex items-center gap-2 text-emerald-800/90 dark:text-emerald-200/90">
                  <TypingDots />
                  <span className="text-xs italic opacity-80">
                    …
                  </span>
                </p>
              )}
            </ConvoBubble>
          ) : null}

          {liveCandidateActive ? (
            <ConvoBubble role="candidate" live>
              {liveCandidateText?.trim() ? (
                <p className="whitespace-pre-wrap">{liveCandidateText}</p>
              ) : (
                <p className="italic text-amber-800/70 dark:text-amber-200/70">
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
        </div>
      </div>
    </div>
  );
}
