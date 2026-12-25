"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Loader2, Pause, Play, RotateCcw } from "lucide-react";
import { useMistakesT } from "@/components/ielts/mistakes/mistakes-i18n";

/** Seconds shown either side of the clip on the seek bar. */
const CLIP_MARGIN_SEC = 20;
/** The −/+ buttons. */
const SEEK_STEP_SEC = 5;

function fmt(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Plays one clip of a Listening part, from `startSec` to `endSec`, with a seek
 * bar around the clip and −/+ 5 s buttons. Tries each URL in turn until one loads.
 */
export function ClipAudioPlayer({
  urls,
  startSec,
  endSec,
  autoPlay = false,
  extra,
}: {
  urls: string[];
  startSec: number;
  endSec: number | null;
  /** Start the clip at once (the quiz: the user has just pressed a button). */
  autoPlay?: boolean;
  /** More chips for the row under the bar (e.g. "Word only"). */
  extra?: ReactNode;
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
  /** "clip": the seek bar spans the answer's sentence and a little either side;
   *  "part": the whole part (after "Play the whole part"). */
  const [view, setView] = useState<"clip" | "part">(endSec != null ? "clip" : "part");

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

  // The bar spans the clip with some room either side (or the whole part);
  // the clip itself is the darker band.
  const partEnd = duration ?? (endSec != null ? endSec + 30 : startSec + 120);
  const barMin = view === "clip" ? Math.max(0, startSec - CLIP_MARGIN_SEC) : 0;
  const barMax = view === "clip" && endSec != null ? Math.min(partEnd, endSec + CLIP_MARGIN_SEC) : partEnd;
  // Playing on past the clip's window (after a seek or "play on"): show the whole
  // part, so the bar and the clock never run past their end. (Setting state while
  // rendering is React's pattern for state derived from other state.)
  if (view === "clip" && (time > barMax + 0.25 || time < barMin - 0.25)) {
    setView("part");
  }
  const pct = (sec: number) =>
    `${Math.min(100, Math.max(0, ((sec - barMin) / Math.max(1, barMax - barMin)) * 100))}%`;
  /** −/+ a few seconds; leaving the clip's window widens the bar to the whole part. */
  const step = (delta: number) => {
    const target = Math.max(0, time + delta);
    if (target < barMin || target > barMax) setView("part");
    seekTo(target);
  };
  const chip =
    "inline-flex shrink-0 items-center gap-1 rounded-full border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-600 transition hover:border-zinc-300 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:text-white";

  const togglePlay = () => {
    const audio = audioRef.current;
    if (playing) {
      audio?.pause();
      return;
    }
    // After a seek ("full"), play from where the bar is. Otherwise resume
    // inside the clip, or start the clip over.
    const resume =
      audio &&
      (mode === "full"
        ? audio.currentTime < (Number.isFinite(audio.duration) ? audio.duration - 0.3 : Infinity)
        : audio.currentTime > startSec && (endSec == null || audio.currentTime < endSec - 0.3));
    playFrom(resume ? audio!.currentTime : startSec, mode);
  };

  return (
    <div className="rounded-2xl border border-zinc-200 bg-zinc-50/70 px-3 py-2.5 dark:border-zinc-700 dark:bg-zinc-800/40">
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
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? t("pause") : time > startSec + 0.5 ? t("playOn") : t("playClip")}
          title={playing ? t("pause") : time > startSec + 0.5 ? t("playOn") : t("playClip")}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-600 text-white shadow-sm transition hover:bg-rose-700 dark:bg-rose-500 dark:hover:bg-rose-400"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : playing ? (
            <Pause className="h-4 w-4" aria-hidden />
          ) : (
            <Play className="ml-0.5 h-4 w-4" aria-hidden />
          )}
        </button>
        <div className="relative h-6 flex-1">
          <div className="pointer-events-none absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700">
            {endSec != null ? (
              <div
                className="absolute inset-y-0 bg-rose-200 dark:bg-rose-500/30"
                style={{ left: pct(startSec), width: `calc(${pct(endSec)} - ${pct(startSec)})` }}
              />
            ) : null}
            <div className="absolute inset-y-0 left-0 rounded-full bg-rose-500" style={{ width: pct(time) }} />
          </div>
          <input
            type="range"
            min={barMin}
            max={barMax}
            step={0.25}
            value={Math.min(Math.max(time, barMin), barMax)}
            onChange={(e) => seekTo(Number(e.target.value))}
            aria-label="Seek"
            className="absolute inset-0 h-6 w-full cursor-pointer appearance-none bg-transparent [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-rose-600 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-rose-600 [&::-webkit-slider-thumb]:shadow"
          />
        </div>
        <span className="shrink-0 text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
          {fmt(time)} / {fmt(view === "clip" && endSec != null ? endSec : partEnd)}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 pl-[52px]">
        <button type="button" className={chip} onClick={() => step(-SEEK_STEP_SEC)} aria-label={`Back ${SEEK_STEP_SEC} seconds`}>
          −{SEEK_STEP_SEC}s
        </button>
        <button type="button" className={chip} onClick={() => step(+SEEK_STEP_SEC)} aria-label={`Forward ${SEEK_STEP_SEC} seconds`}>
          +{SEEK_STEP_SEC}s
        </button>
        <button type="button" className={chip} onClick={() => playFrom(startSec, "clip")}>
          <RotateCcw className="h-3 w-3" aria-hidden />
          {t("replayClip")}
        </button>
        <button
          type="button"
          className={chip}
          onClick={() => {
            setView("part");
            playFrom(0, "full");
          }}
        >
          {t("playFullPart")}
        </button>
        {extra}
      </div>
    </div>
  );
}
