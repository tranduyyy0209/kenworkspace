"use client";

import { CandidateSpeakingAvatar } from "@/components/ielts-speaking/candidate-speaking-avatar";
import { AgentSpeakingAvatar } from "@/features/call-ken/components/agent-speaking-avatar";

function VoiceBars({ className = "" }: { className?: string }) {
  return (
    <div
      className={`flex h-4 items-end justify-center gap-[3px] ${className}`}
      aria-hidden
    >
      {[0, 1, 2, 3, 4].map((index) => (
        <span
          key={index}
          className="inline-block w-1 rounded-full bg-emerald-600 animate-[voiceBar_1s_ease-in-out_infinite] dark:bg-emerald-400"
          style={{ animationDelay: `${index * 0.1}s` }}
        />
      ))}
    </div>
  );
}

export function SpeakingParticipantTile({
  role,
  label,
  isSpeaking,
  isActive = false,
  examinerImageSrc,
}: {
  role: "examiner" | "candidate";
  label: string;
  isSpeaking: boolean;
  isActive?: boolean;
  examinerImageSrc?: string;
}) {
  const isExaminer = role === "examiner";

  return (
    <div className="flex w-[9.5rem] shrink-0 flex-col items-center pt-0.5">
      <div
        className={`mb-2.5 flex min-h-[1.75rem] w-full items-center justify-center rounded-full px-3 py-1.5 text-center text-[11px] font-semibold uppercase tracking-wide shadow-sm ring-1 ${
          isSpeaking
            ? isExaminer
              ? "bg-emerald-50 text-emerald-800 ring-emerald-200/80 dark:bg-emerald-950/50 dark:text-emerald-200 dark:ring-emerald-800/60"
              : "bg-amber-50 text-amber-900 ring-amber-200/80 dark:bg-amber-950/50 dark:text-amber-200 dark:ring-amber-800/60"
            : "bg-white/90 text-zinc-600 ring-zinc-200/80 dark:bg-zinc-800/90 dark:text-zinc-300 dark:ring-zinc-600/50"
        }`}
      >
        {label}
      </div>

      <div
        className={`relative flex h-[4.75rem] w-full items-center justify-center rounded-2xl ${
          isSpeaking
            ? isExaminer
              ? "bg-emerald-100/40 ring-1 ring-emerald-200/60 dark:bg-emerald-950/30 dark:ring-emerald-800/40"
              : "bg-amber-100/50 ring-1 ring-amber-200/70 dark:bg-amber-950/35 dark:ring-amber-800/45"
            : "bg-white/60 ring-1 ring-zinc-200/70 dark:bg-zinc-800/50 dark:ring-zinc-600/40"
        }`}
      >
        {isExaminer ? (
          <AgentSpeakingAvatar
            isSpeaking={isSpeaking}
            isCallActive={isActive && !isSpeaking}
            size="compact"
            imageSrc={examinerImageSrc}
            showSpeakingIndicator={false}
          />
        ) : (
          <CandidateSpeakingAvatar
            isSpeaking={isSpeaking}
            isActive={isActive && !isSpeaking}
            size="compact"
          />
        )}
      </div>

      <div className="mt-2 flex h-5 w-full items-center justify-center">
        {isSpeaking && isExaminer ? (
          <VoiceBars />
        ) : isSpeaking && !isExaminer ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-red-600 ring-1 ring-red-200/80 dark:bg-red-950/40 dark:text-red-300 dark:ring-red-900/50">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-red-500" />
            </span>
            Rec
          </span>
        ) : (
          <span className="h-5" aria-hidden />
        )}
      </div>
    </div>
  );
}
