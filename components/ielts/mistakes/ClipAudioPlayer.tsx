"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Pause, Play, RotateCcw } from "lucide-react";
import { btnPrimary, btnSecondary } from "@/components/ielts/mistakes/mistake-ui";
import { useMistakesT } from "@/components/ielts/mistakes/mistakes-i18n";

function fmt(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Plays one clip of a Listening part: from `startSec` (about 30 s before the
 * answer) to `endSec`. Tries each URL in turn until one loads.
 */
export function ClipAudioPlayer({
  urls,
  startSec,
  endSec,
  approx = false,
}: {
  urls: string[];
  startSec: number;
  endSec: number | null;
  /** The clip window was estimated from the transcript, not word timings. */
  approx?: boolean;
}) {
  const { t } = useMistakesT();
  const audioRef = useRef<HTMLAudioElement>(null);
  const [urlIndex, setUrlIndex] = useState(0);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [time, setTime] = useState(startSec);
  /** "clip" stops at endSec; "full" plays on to the end of the part. */
  const [mode, setMode] = useState<"clip" | "full">("clip");

  useEffect(() => {
    const audio = audioRef.current;
    return () => audio?.pause();
  }, []);

  const playFrom = useCallback(
    (sec: number, mode: "clip" | "full") => {
      const audio = audioRef.current;
      if (!audio) return;
      setMode(mode);
      const go = () => {
        audio.currentTime = sec;
        setLoading(false);
        void audio.play().catch(() => setPlaying(false));
      };
      if (audio.readyState >= 1) {
        go();
      } else {
        setLoading(true);
        audio.addEventListener("loadedmetadata", go, { once: true });
        audio.load();
      }
    },
    [],
  );

  const onTimeUpdate = () => {
    const audio = audioRef.current;
    if (!audio) return;
    setTime(audio.currentTime);
    if (mode === "clip" && endSec != null && audio.currentTime >= endSec) {
      audio.pause();
    }
  };

  if (failed || urls.length === 0) {
    return (
      <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
        {t("audioFailed")}
      </p>
    );
  }

  const clipLength = endSec != null ? endSec - startSec : null;
  const progress =
    clipLength && clipLength > 0 ? Math.min(1, Math.max(0, (time - startSec) / clipLength)) : 0;

  return (
    <div className="rounded-xl border border-amber-200/70 bg-amber-50/60 p-3 dark:border-amber-500/20 dark:bg-amber-500/5">
      <audio
        ref={audioRef}
        src={urls[urlIndex]}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={onTimeUpdate}
        onError={() => {
          setLoading(false);
          if (urlIndex + 1 < urls.length) setUrlIndex((i) => i + 1);
          else setFailed(true);
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        {playing ? (
          <button type="button" className={btnPrimary} onClick={() => audioRef.current?.pause()}>
            <Pause className="h-4 w-4" aria-hidden />
            {t("pause")}
          </button>
        ) : (
          <button
            type="button"
            className={btnPrimary}
            onClick={() => {
              const audio = audioRef.current;
              // Resume inside the clip; otherwise start the clip over.
              const resume =
                audio && audio.currentTime > startSec && (endSec == null || audio.currentTime < endSec - 0.3);
              playFrom(resume ? audio!.currentTime : startSec, mode);
            }}
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
            {time > startSec + 0.5 ? t("playOn") : t("playClip")}
          </button>
        )}
        <button type="button" className={btnSecondary} onClick={() => playFrom(startSec, "clip")}>
          <RotateCcw className="h-4 w-4" aria-hidden />
          {t("replayClip")}
        </button>
        <button type="button" className={btnSecondary} onClick={() => playFrom(0, "full")}>
          {t("playFullPart")}
        </button>
        <span className="ml-auto text-xs tabular-nums text-amber-800/80 dark:text-amber-200/80">
          {fmt(time)}
          {endSec != null && mode === "clip" ? ` / ${fmt(endSec)}` : ""}
        </span>
      </div>
      {clipLength ? (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-amber-200/60 dark:bg-amber-500/20">
          <div className="h-full rounded-full bg-amber-500 transition-[width]" style={{ width: `${progress * 100}%` }} />
        </div>
      ) : null}
      <p className="mt-2 text-[11px] text-amber-800/70 dark:text-amber-200/70">
        {endSec == null
          ? t("audioNoTiming")
          : approx
            ? t("audioApprox")
            : t("audioExact")}
      </p>
    </div>
  );
}
