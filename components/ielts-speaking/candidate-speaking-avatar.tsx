"use client";

import Image from "next/image";
import { useAuth } from "@/lib/auth-context";
import { User } from "lucide-react";

function cx(...parts: (string | false | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

type CandidateSpeakingAvatarProps = {
  isSpeaking: boolean;
  isActive?: boolean;
  className?: string;
  imageSrc?: string | null;
  size?: "default" | "compact";
};

export function CandidateSpeakingAvatar({
  isSpeaking,
  isActive = false,
  className,
  imageSrc,
  size = "default",
}: CandidateSpeakingAvatarProps) {
  const { user } = useAuth();
  const src = imageSrc ?? user?.avatarUrl ?? null;
  const compact = size === "compact";

  return (
    <div className={cx("relative flex items-center justify-center", className)}>
      <div
        className={cx(
          "absolute rounded-full transition-all duration-300",
          compact
            ? isSpeaking
              ? "h-16 w-16 bg-amber-400/25 blur-[1px]"
              : isActive
                ? "h-14 w-14 bg-amber-400/15 blur-[1px] animate-[callPulse_1.2s_ease-in-out_infinite]"
                : "h-12 w-12 bg-zinc-400/5"
            : isSpeaking
              ? "h-[6.8rem] w-[6.8rem] bg-amber-400/25 blur-[2px]"
              : isActive
                ? "h-[6rem] w-[6rem] bg-amber-400/15 blur-[1px] animate-[callPulse_1.2s_ease-in-out_infinite]"
                : "h-24 w-24 bg-zinc-400/5",
        )}
      />

      <div
        className={cx(
          "absolute rounded-full border transition-all duration-300",
          compact
            ? isSpeaking
              ? "h-[3.6rem] w-[3.6rem] border-amber-500/60 animate-pulse"
              : isActive
                ? "h-[3.45rem] w-[3.45rem] border-amber-400/35 animate-[callPulse_1.2s_ease-in-out_infinite]"
                : "h-[3.4rem] w-[3.4rem] border-zinc-300/30 dark:border-zinc-500/30"
            : isSpeaking
              ? "h-[6.15rem] w-[6.15rem] border-amber-500/60 animate-pulse"
              : isActive
                ? "h-[5.95rem] w-[5.95rem] border-amber-400/35 animate-[callPulse_1.2s_ease-in-out_infinite]"
                : "h-[5.9rem] w-[5.9rem] border-zinc-300/30 dark:border-zinc-500/30",
        )}
      />

      <div
        className={cx(
          "relative overflow-hidden rounded-full bg-gradient-to-br from-sky-100 to-sky-200 shadow-lg ring-2 ring-white/70 dark:from-sky-900 dark:to-sky-950",
          compact ? "h-12 w-12" : "h-[5.5rem] w-[5.5rem]",
        )}
      >
        {src ? (
          <Image
            src={src}
            alt=""
            fill
            className="object-cover"
            referrerPolicy="no-referrer"
            unoptimized
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-sky-700 dark:text-sky-300">
            <User
              className={compact ? "h-5 w-5" : "h-10 w-10"}
              strokeWidth={1.5}
            />
          </div>
        )}
      </div>

      {isSpeaking && !compact && (
        <div
          className="absolute -bottom-7 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-white/90 px-3 py-1.5 shadow-sm ring-1 ring-black/5 dark:bg-zinc-800/90 dark:ring-zinc-600/50"
          aria-live="polite"
        >
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
          </span>
          <span className="text-[10px] font-semibold uppercase tracking-wide text-red-600 dark:text-red-400">
            Rec
          </span>
        </div>
      )}
    </div>
  );
}
