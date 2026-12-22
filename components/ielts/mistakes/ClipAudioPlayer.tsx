"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Pause, Play, RotateCcw, RotateCw } from "lucide-react";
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
  autoPlay = false,
}: {
  urls: string[];
  startSec: number;
  endSec: number | null;
  /** The clip window was estimated from the transcript, not word timings. */
  approx?: boolean;
  /** Start the clip at once (the quiz: the user has just pressed a button). */
  autoPlay?: boolean;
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
  /** Length of the whole part, once the audio's metadata has loaded. */
  const [duration, setDuration] = useState<number | null>(null);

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

  /**
   * Move to any point of the part (the estimated clip is not always right).
   * Keeps playing if it was playing, and stops cutting off at the clip end.
   */
  const seekTo = useCallback((sec: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    setMode("full");
    const target = Math.max(0, sec);
    setTime(target);
    if (audio.readyState >= 1) {
      audio.currentTime = Math.min(target, Number.isFinite(audio.duration) ? audio.duration : target);
    } else {
      audio.addEventListener("loadedmetadata", () => { audio.currentTime = target; }, { once: true });
      audio.load();
    }
  }, []);

  const autoPlayedRef = useRef(false);
  useEffect(() => {
    if (!autoPlay || autoPlayedRef.current) return;
    autoPlayedRef.current = true;
    playFrom(startSec, "clip");
  }, [autoPlay, playFrom, startSec]);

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

  // The bar covers the whole part; the estimated clip is the darker band.
  const barMax = duration ?? (endSec != null ? endSec + 30 : startSec + 120);
  const pct = (sec: number) => `${Math.min(100, Math.max(0, (sec / barMax) * 100))}%`;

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
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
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
              // After a seek ("full"), play from where the bar is. Otherwise
              // resume inside the clip, or start the clip over.
              const resume =
                audio &&
                (mode === "full"
                  ? audio.currentTime < (Number.isFinite(audio.duration) ? audio.duration - 0.3 : Infinity)
                  : audio.currentTime > startSec && (endSec == null || audio.currentTime < endSec - 0.3));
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
          {endSec != null && mode === "clip" ? ` / ${fmt(endSec)}` : duration ? ` / ${fmt(duration)}` : ""}
        </span>
      </div>
      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          className="shrink-0 rounded-md p-1 text-amber-800/80 transition hover:bg-amber-100 dark:text-amber-200/80 dark:hover:bg-amber-500/10"
          onClick={() => seekTo(time - 10)}
          title="-10s"
          aria-label="Back 10 seconds"
        >
          <RotateCcw className="h-4 w-4" aria-hidden />
        </button>
        <div className="relative h-5 flex-1">
          <div className="pointer-events-none absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-amber-200/60 dark:bg-amber-500/20">
            {endSec != null ? (
              <div
                className="absolute inset-y-0 bg-amber-300/80 dark:bg-amber-500/30"
                style={{ left: pct(startSec), width: `calc(${pct(endSec)} - ${pct(startSec)})` }}
              />
            ) : null}
            <div className="absolute inset-y-0 left-0 rounded-full bg-amber-500" style={{ width: pct(time) }} />
          </div>
          <input
            type="range"
            min={0}
            max={barMax}
            step={0.5}
            value={Math.min(time, barMax)}
            onChange={(e) => seekTo(Number(e.target.value))}
            aria-label="Seek"
            className="absolute inset-0 h-5 w-full cursor-pointer appearance-none bg-transparent accent-amber-600 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-amber-600 [&::-webkit-slider-thumb]:shadow"
          />
        </div>
        <button
          type="button"
          className="shrink-0 rounded-md p-1 text-amber-800/80 transition hover:bg-amber-100 dark:text-amber-200/80 dark:hover:bg-amber-500/10"
          onClick={() => seekTo(time + 10)}
          title="+10s"
          aria-label="Forward 10 seconds"
        >
          <RotateCw className="h-4 w-4" aria-hidden />
        </button>
      </div>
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
