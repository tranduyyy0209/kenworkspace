"use client";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { useSyncedRef } from "@/hooks/use-synced-ref";
import { RotateCcw, RotateCw, Volume2, VolumeX } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { Tooltip } from "@/components/ui/Tooltip";

interface Props {
  src: string;
  onError?: () => void;
  /** Fired on timeupdate / seek — for transcript karaoke sync. */
  onTimeUpdate?: (currentTimeSec: number) => void;
  /** When audio.duration is missing (streaming MP3), use bundled part length. */
  fallbackDurationSec?: number;
  /** Inline toolbar — smaller controls, tighter padding. */
  compact?: boolean;
}

export type AudioPlayerHandle = {
  seekTo: (timeSec: number, opts?: { play?: boolean }) => void;
};

function getPlaybackDuration(
  audio: HTMLAudioElement,
  fallbackSec?: number,
): number {
  const d = audio.duration;
  if (Number.isFinite(d) && d > 0) return d;
  if (audio.seekable.length > 0) {
    const end = audio.seekable.end(audio.seekable.length - 1);
    if (Number.isFinite(end) && end > 0) return end;
  }
  if (fallbackSec && fallbackSec > 0) return fallbackSec;
  return 0;
}

function fmt(s: number) {
  if (!isFinite(s)) return "0:00";
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, "0")}`;
}

export const AudioPlayer = forwardRef<AudioPlayerHandle, Props>(function AudioPlayer(
  {
    src,
    onError,
    onTimeUpdate,
    fallbackDurationSec,
    compact = false,
  },
  ref,
) {
  const { t } = useI18n();
  const audioRef = useRef<HTMLAudioElement>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const setupDone = useRef(false);
  const barRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const [dragPct, setDragPct] = useState<number | null>(null);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [webAudioActive, setWebAudioActive] = useState(false);
  const fallbackDurationRef = useSyncedRef(fallbackDurationSec);

  const effectiveDuration =
    duration > 0
      ? duration
      : fallbackDurationSec && fallbackDurationSec > 0
        ? fallbackDurationSec
        : 0;

  const readDuration = useCallback((audio: HTMLAudioElement | null) => {
    if (!audio) return fallbackDurationRef.current ?? 0;
    const d = getPlaybackDuration(audio, fallbackDurationRef.current);
    if (d > 0) return d;
    return fallbackDurationRef.current ?? 0;
  }, [fallbackDurationRef]);

  const onTimeUpdateRef = useSyncedRef(onTimeUpdate);

  const emitTime = useCallback(
    (audio: HTMLAudioElement | null) => {
      if (!audio) return;
      const t = audio.currentTime;
      setCurrentTime(t);
      const d = readDuration(audio);
      if (d > 0) setDuration(d);
      onTimeUpdateRef.current?.(t);
    },
    [readDuration, onTimeUpdateRef],
  );

  const resumeCtx = useCallback(async () => {
    if (ctxRef.current?.state === "suspended") {
      await ctxRef.current.resume().catch(() => {});
    }
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      seekTo: (timeSec: number, opts?: { play?: boolean }) => {
        const audio = audioRef.current;
        if (!audio) return;
        const max = readDuration(audio);
        if (max <= 0) return;
        audio.currentTime = Math.max(0, Math.min(max, timeSec));
        emitTime(audio);
        if (opts?.play) {
          void resumeCtx().then(() => {
            void audio.play().catch(() => {});
          });
        }
      },
    }),
    [emitTime, readDuration, resumeCtx],
  );

  const previewAtRatio = useCallback(
    (ratio: number) => {
      const max = effectiveDuration;
      if (max <= 0) return;
      const t = Math.max(0, Math.min(max, ratio * max));
      onTimeUpdateRef.current?.(t);
    },
    [effectiveDuration, onTimeUpdateRef],
  );

  useEffect(() => {
    setCurrentTime(0);
    setDuration(
      fallbackDurationSec && fallbackDurationSec > 0 ? fallbackDurationSec : 0,
    );
    setPlaying(false);
    setDragPct(null);
    draggingRef.current = false;
    setupDone.current = false;
    ctxRef.current = null;
    gainRef.current = null;
    setWebAudioActive(false);
  }, [src, fallbackDurationSec]);

  useEffect(() => {
    if (fallbackDurationSec && fallbackDurationSec > 0) {
      setDuration((prev) =>
        prev > 0 && Number.isFinite(prev) ? prev : fallbackDurationSec,
      );
    }
  }, [fallbackDurationSec]);

  const ensureWebAudio = useCallback(() => {
    if (setupDone.current) return;
    const audio = audioRef.current;
    if (!audio) return;
    try {
      const Ctor: typeof AudioContext =
        window.AudioContext ??
        (window as Window & { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      const gain = ctx.createGain();
      gain.gain.value = muted ? 0 : volume;
      ctx.createMediaElementSource(audio).connect(gain);
      gain.connect(ctx.destination);
      ctxRef.current = ctx;
      gainRef.current = gain;
      setupDone.current = true;
      setWebAudioActive(true);
      audio.volume = 1;
    } catch {}
  }, [volume, muted]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const effective = muted ? 0 : volume;
    if (gainRef.current) {
      gainRef.current.gain.value = effective;
      audio.volume = 1;
    } else {
      audio.volume = Math.min(1, effective);
    }
  }, [volume, muted]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    await resumeCtx();
    if (audio.paused) await audio.play().catch(() => {});
    else audio.pause();
  };

  const skip = (delta: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const max = readDuration(audio);
    if (max <= 0) return;
    audio.currentTime = Math.max(0, Math.min(max, audio.currentTime + delta));
    emitTime(audio);
  };

  function clientXToRatio(clientX: number): number {
    const bar = barRef.current;
    if (!bar) return 0;
    const rect = bar.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  }

  function commitSeek(ratio: number) {
    const audio = audioRef.current;
    if (!audio) return;
    const max = effectiveDuration > 0 ? effectiveDuration : readDuration(audio);
    if (max <= 0) return;
    audio.currentTime = ratio * max;
    emitTime(audio);
  }

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = true;
    const ratio = clientXToRatio(e.clientX);
    setDragPct(ratio * 100);
    previewAtRatio(ratio);
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    const ratio = clientXToRatio(e.clientX);
    setDragPct(ratio * 100);
    previewAtRatio(ratio);
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    commitSeek(clientXToRatio(e.clientX));
    setDragPct(null);
  }

  const displayPct =
    dragPct !== null
      ? dragPct
      : effectiveDuration > 0
        ? (currentTime / effectiveDuration) * 100
        : 0;

  const displayVol = muted ? 0 : volume;
  const maxVol = webAudioActive ? 3 : 1;
  const displayTime =
    dragPct !== null
      ? (dragPct / 100) * effectiveDuration
      : currentTime;

  return (
    <div
      className={
        compact
          ? "listening-audio-bar flex w-full min-w-0 items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1 dark:border-zinc-600 dark:bg-zinc-800/80"
          : "listening-audio-bar flex w-full min-w-0 items-center gap-2.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 shadow-sm dark:border-zinc-600 dark:bg-zinc-800/80 sm:gap-3 sm:px-4 sm:py-3"
      }
    >
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onError={onError}
        onSeeked={() => emitTime(audioRef.current)}
        onTimeUpdate={() => {
          if (draggingRef.current) return;
          emitTime(audioRef.current);
        }}
        onLoadedMetadata={() => {
          const audio = audioRef.current;
          if (!audio) return;
          const d = readDuration(audio);
          if (d > 0) setDuration(d);
        }}
        onDurationChange={() => {
          const audio = audioRef.current;
          if (!audio) return;
          const d = readDuration(audio);
          if (d > 0) setDuration(d);
        }}
        onLoadedData={() => {
          const audio = audioRef.current;
          if (!audio) return;
          const d = readDuration(audio);
          if (d > 0) setDuration(d);
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />

      <div className={`flex shrink-0 items-center ${compact ? "gap-0.5" : "gap-1"}`}>
        <Tooltip content={t("audioBack10s")}>
          <button
            type="button"
            onClick={() => skip(-10)}
            className={`flex cursor-pointer items-center justify-center rounded-md text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-700 dark:hover:text-zinc-50 ${
              compact ? "h-7 w-7" : "h-9 w-9 rounded-lg"
            }`}
          >
            <RotateCcw className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} />
          </button>
        </Tooltip>

        <Tooltip content={playing ? t("audioPause") : t("audioPlay")}>
          <button
            type="button"
            onClick={togglePlay}
            className={`flex shrink-0 cursor-pointer items-center justify-center rounded-full bg-zinc-900 text-white hover:bg-zinc-800 active:scale-95 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200 ${
              compact ? "h-7 w-7" : "h-10 w-10 shadow-sm"
            }`}
          >
            {playing ? (
              <svg viewBox="0 0 16 16" fill="currentColor" className={compact ? "h-3 w-3" : "h-4 w-4"}>
                <rect x="3" y="2" width="4" height="12" rx="1" />
                <rect x="9" y="2" width="4" height="12" rx="1" />
              </svg>
            ) : (
              <svg
                viewBox="0 0 16 16"
                fill="currentColor"
                className={`translate-x-px ${compact ? "h-3 w-3" : "h-4 w-4"}`}
              >
                <path d="M4 2.5l9 5.5-9 5.5V2.5z" />
              </svg>
            )}
          </button>
        </Tooltip>

        <Tooltip content={t("audioForward10s")}>
          <button
            type="button"
            onClick={() => skip(10)}
            className={`flex cursor-pointer items-center justify-center rounded-md text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-700 dark:hover:text-zinc-50 ${
              compact ? "h-7 w-7" : "h-9 w-9 rounded-lg"
            }`}
          >
            <RotateCw className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} />
          </button>
        </Tooltip>
      </div>

      <div className={`flex min-w-0 flex-1 items-center ${compact ? "gap-1" : "gap-2"}`}>
        <span
          className={`hidden shrink-0 text-right tabular-nums text-zinc-600 dark:text-zinc-300 sm:inline ${
            compact ? "w-8 text-[10px]" : "w-10 text-xs"
          }`}
        >
          {fmt(displayTime)}
        </span>

        <div
          ref={barRef}
          className={`group relative min-w-[4rem] flex-1 cursor-pointer touch-none ${
            compact ? "h-2.5 sm:min-w-[5rem]" : "h-4 sm:min-w-[8rem]"
          }`}
          role="slider"
          aria-valuemin={0}
          aria-valuemax={effectiveDuration}
          aria-valuenow={displayTime}
          aria-label={t("audioPlay")}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div
            className={`absolute w-full rounded-full bg-zinc-200 dark:bg-zinc-600 ${
              compact ? "inset-y-[3px]" : "inset-y-[5px]"
            }`}
          />
          <div
            className={`absolute rounded-full bg-zinc-800 dark:bg-zinc-200 ${
              compact ? "inset-y-[3px]" : "inset-y-[5px]"
            }`}
            style={{ width: `${displayPct}%` }}
          />
          <div
            className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-zinc-900 group-hover:scale-110 dark:border-zinc-800 dark:bg-zinc-100 ${
              compact ? "h-2.5 w-2.5" : "h-3.5 w-3.5 shadow"
            }`}
            style={{ left: `${displayPct}%` }}
          />
        </div>

        <span
          className={`hidden shrink-0 tabular-nums text-zinc-600 dark:text-zinc-300 sm:inline ${
            compact ? "w-8 text-[10px]" : "w-10 text-xs"
          }`}
        >
          {fmt(effectiveDuration)}
        </span>
        <span
          className={`shrink-0 tabular-nums text-zinc-600 dark:text-zinc-300 sm:hidden ${
            compact ? "text-[10px]" : "text-xs"
          }`}
        >
          {fmt(displayTime)}/{fmt(effectiveDuration)}
        </span>
      </div>

      <div className={`flex shrink-0 items-center ${compact ? "gap-0.5" : "gap-1.5"}`}>
        <Tooltip content={t("audioMuteTooltip")}>
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className={`flex cursor-pointer items-center justify-center rounded-md text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-700 ${
              compact ? "h-7 w-7" : "h-9 w-9 rounded-lg"
            }`}
          >
            {muted ? (
              <VolumeX className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} />
            ) : (
              <Volume2 className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} />
            )}
          </button>
        </Tooltip>

        <Tooltip content={t("audioVolumeTooltip")}>
          <div className={`hidden items-center sm:flex ${compact ? "gap-1" : "gap-1.5"}`}>
            <input
              type="range"
              min={0}
              max={maxVol}
              step={0.05}
              value={displayVol}
              onChange={(e) => {
                const v = Number(e.target.value);
                setVolume(v);
                setMuted(v === 0);
                if (v > 1) ensureWebAudio();
              }}
              aria-label={t("audioVolumeTooltip")}
              className={`cursor-pointer accent-zinc-700 dark:accent-zinc-300 ${
                compact ? "h-1 w-14" : "h-1.5 w-20"
              }`}
            />
            {!compact ? (
              <span
                className={`w-9 text-right text-xs tabular-nums ${
                  displayVol > 1
                    ? "font-semibold text-amber-600 dark:text-amber-400"
                    : "text-zinc-500 dark:text-zinc-400"
                }`}
              >
                {Math.round(displayVol * 100)}%
              </span>
            ) : null}
          </div>
        </Tooltip>
      </div>
    </div>
  );
});
