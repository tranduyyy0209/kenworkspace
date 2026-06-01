"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { RotateCcw, RotateCw, Volume2, VolumeX } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { Tooltip } from "@/components/ui/Tooltip";

interface Props {
  src: string;
  onError?: () => void;
}

function fmt(s: number) {
  if (!isFinite(s)) return "0:00";
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, "0")}`;
}

export function AudioPlayer({ src, onError }: Props) {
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

  const resumeCtx = async () => {
    if (ctxRef.current?.state === "suspended") {
      await ctxRef.current.resume().catch(() => {});
    }
  };

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    ensureWebAudio();
    await resumeCtx();
    if (audio.paused) await audio.play().catch(() => {});
    else audio.pause();
  };

  const skip = (delta: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = Math.max(
      0,
      Math.min(audio.duration || 0, audio.currentTime + delta),
    );
  };

  function clientXToRatio(clientX: number): number {
    const bar = barRef.current;
    if (!bar) return 0;
    const rect = bar.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  }

  function commitSeek(ratio: number) {
    const audio = audioRef.current;
    if (!audio || !audio.duration) return;
    audio.currentTime = ratio * audio.duration;
    setCurrentTime(audio.currentTime);
  }

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = true;
    setDragPct(clientXToRatio(e.clientX) * 100);
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    setDragPct(clientXToRatio(e.clientX) * 100);
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    commitSeek(clientXToRatio(e.clientX));
    setDragPct(null);
  }

  const displayPct =
    dragPct !== null ? dragPct : duration ? (currentTime / duration) * 100 : 0;

  const displayVol = muted ? 0 : volume;
  const maxVol = webAudioActive ? 3 : 1;
  const displayTime =
    dragPct !== null ? (dragPct / 100) * duration : currentTime;

  return (
    <div className="listening-audio-bar flex w-full min-w-0 flex-wrap items-center gap-2">
      <audio
        ref={audioRef}
        src={src}
        crossOrigin="anonymous"
        preload="metadata"
        onError={onError}
        onTimeUpdate={() => {
          if (!draggingRef.current)
            setCurrentTime(audioRef.current?.currentTime ?? 0);
        }}
        onLoadedMetadata={() => setDuration(audioRef.current?.duration ?? 0)}
        onDurationChange={() => setDuration(audioRef.current?.duration ?? 0)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />

      <div className="flex shrink-0 items-center gap-0.5">
        <Tooltip content={t("audioBack10s")}>
          <button
            type="button"
            onClick={() => skip(-10)}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-200/80 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </Tooltip>

        <Tooltip content={playing ? t("audioPause") : t("audioPlay")}>
          <button
            type="button"
            onClick={togglePlay}
            className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-zinc-900 text-white hover:bg-zinc-800 active:scale-95 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {playing ? (
              <svg viewBox="0 0 16 16" fill="currentColor" className="h-3.5 w-3.5">
                <rect x="3" y="2" width="4" height="12" rx="1" />
                <rect x="9" y="2" width="4" height="12" rx="1" />
              </svg>
            ) : (
              <svg
                viewBox="0 0 16 16"
                fill="currentColor"
                className="h-3.5 w-3.5 translate-x-px"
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
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-200/80 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
        </Tooltip>
      </div>

      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <span className="w-8 shrink-0 text-right text-[10px] tabular-nums text-zinc-400 dark:text-zinc-500">
          {fmt(displayTime)}
        </span>

        <div
          ref={barRef}
          className="group relative h-2.5 min-w-0 flex-1 cursor-pointer"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div className="absolute inset-y-[4px] w-full rounded-full bg-zinc-200 dark:bg-zinc-700" />
          <div
            className="absolute inset-y-[4px] rounded-full bg-zinc-700 dark:bg-zinc-300"
            style={{ width: `${displayPct}%` }}
          />
          <div
            className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-zinc-800 shadow group-hover:scale-110 dark:bg-white"
            style={{ left: `${displayPct}%` }}
          />
        </div>

        <span className="w-8 shrink-0 text-[10px] tabular-nums text-zinc-400 dark:text-zinc-500">
          {fmt(duration)}
        </span>
      </div>

      <div className="hidden shrink-0 items-center gap-0.5 sm:flex">
        <Tooltip content={t("audioMuteTooltip")}>
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-200/80 dark:text-zinc-400 dark:hover:bg-zinc-800"
          >
            {muted ? (
              <VolumeX className="h-3.5 w-3.5" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" />
            )}
          </button>
        </Tooltip>

        <Tooltip content={t("audioVolumeTooltip")}>
          <div className="flex items-center gap-1">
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
              className="h-1 w-16 cursor-pointer accent-zinc-600"
            />
            <span
              className={`w-8 text-right text-[10px] tabular-nums ${
                displayVol > 1
                  ? "font-semibold text-amber-500"
                  : "text-zinc-400 dark:text-zinc-500"
              }`}
            >
              {Math.round(displayVol * 100)}%
            </span>
          </div>
        </Tooltip>
      </div>
    </div>
  );
}
