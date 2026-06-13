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
          className="inline-block w-1 rounded-full bg-zinc-500 animate-[voiceBar_1s_ease-in-out_infinite] dark:bg-zinc-400"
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
  size = "compact",
}: {
  role: "examiner" | "candidate";
  label: string;
  isSpeaking: boolean;
  isActive?: boolean;
  examinerImageSrc?: string;
  size?: "compact" | "large";
}) {
  const isExaminer = role === "examiner";
  const large = size === "large";

  return (
    <div
      className={`flex shrink-0 flex-col items-center pt-0.5 ${large ? "w-[11.5rem]" : "w-[9.5rem]"}`}
    >
      <div
        className={`mb-2.5 flex min-h-[1.75rem] w-full items-center justify-center rounded-full px-3 py-1.5 text-center text-[11px] font-semibold uppercase tracking-wide shadow-sm ring-1 ${
          isSpeaking
            ? isExaminer
              ? "bg-zinc-100 text-zinc-800 ring-zinc-300/80 dark:bg-zinc-800 dark:text-zinc-100 dark:ring-zinc-600"
              : "bg-zinc-100 text-zinc-800 ring-zinc-300/80 dark:bg-zinc-800 dark:text-zinc-100 dark:ring-zinc-600"
            : "bg-white/90 text-zinc-600 ring-zinc-200/80 dark:bg-zinc-800/90 dark:text-zinc-300 dark:ring-zinc-600/50"
        }`}
      >
        {label}
      </div>

      <div
        className={`relative flex w-full items-center justify-center rounded-2xl ${
          large ? "h-[7.25rem]" : "h-[4.75rem]"
        } ${
          isSpeaking
            ? "bg-zinc-100/80 ring-1 ring-zinc-300/70 dark:bg-zinc-800/60 dark:ring-zinc-600"
            : "bg-white/60 ring-1 ring-zinc-200/70 dark:bg-zinc-800/50 dark:ring-zinc-600/40"
        }`}
      >
        {isExaminer ? (
          <AgentSpeakingAvatar
            isSpeaking={isSpeaking}
            isCallActive={isActive && !isSpeaking}
            size={large ? "default" : "compact"}
            imageSrc={examinerImageSrc}
            showSpeakingIndicator={false}
          />
        ) : (
          <CandidateSpeakingAvatar
            isSpeaking={isSpeaking}
            isActive={isActive && !isSpeaking}
            size={large ? "default" : "compact"}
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
