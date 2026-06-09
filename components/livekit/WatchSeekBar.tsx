"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  parseYoutubeStoryboardSpec,
  youtubeStoryboardTileAt,
  type YoutubeStoryboardLevel,
} from "@/lib/youtube-storyboard";

export type WatchSeekBarProps = {
  duration: number;
  displayTime: number;
  disabled: boolean;
  seekLabel: string;
  formatTime: (seconds: number) => string;
  youtubeId: string | null;
  videoSrc: string | null;
  onPointerDownScrub: () => void;
  onScrubChange: (time: number) => void;
  onScrubEnd: () => void;
};

const PREVIEW_W = 160;
const PREVIEW_H = 90;

type PreviewState = {
  time: number;
  leftPx: number;
  yt?: {
    imageUrl: string;
    thumbWidth: number;
    thumbHeight: number;
    offsetX: number;
    offsetY: number;
  };
};

function timeFromPointer(
  clientX: number,
  track: HTMLDivElement,
  duration: number,
): number {
  const rect = track.getBoundingClientRect();
  if (rect.width <= 0 || duration <= 0) return 0;
  const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  return ratio * duration;
}

function FileSeekPreview({ src, time }: { src: string; time: number }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const seekGenRef = useRef(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.src !== src) {
      v.src = src;
      v.load();
    }
  }, [src]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;

    const gen = ++seekGenRef.current;
    setReady(false);

    const markReady = () => {
      if (gen !== seekGenRef.current) return;
      setReady(v.readyState >= 2 && v.videoWidth > 0);
    };

    const onSeeked = () => {
      v.removeEventListener("seeked", onSeeked);
      v.removeEventListener("loadeddata", onSeeked);
      markReady();
    };

    v.addEventListener("seeked", onSeeked);
    v.addEventListener("loadeddata", onSeeked);

    try {
      if (Math.abs(v.currentTime - time) > 0.08) {
        v.currentTime = time;
      } else {
        markReady();
      }
    } catch {
      setReady(false);
    }

    return () => {
      v.removeEventListener("seeked", onSeeked);
      v.removeEventListener("loadeddata", onSeeked);
    };
  }, [time, src]);

  return (
    <>
      {!ready ? (
        <div className="absolute inset-0 flex items-center justify-center bg-zinc-900">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-zinc-600 border-t-zinc-200" />
        </div>
      ) : null}
      <video
        ref={videoRef}
        className="h-full w-full object-cover"
        muted
        playsInline
        preload="metadata"
        tabIndex={-1}
        aria-hidden
      />
    </>
  );
}

export function WatchSeekBar({
  duration,
  displayTime,
  disabled,
  seekLabel,
  formatTime,
  youtubeId,
  videoSrc,
  onPointerDownScrub,
  onScrubChange,
  onScrubEnd,
}: WatchSeekBarProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const previewDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewSeekGenRef = useRef(0);
  const ytLevelsRef = useRef<YoutubeStoryboardLevel[] | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [filePreviewTime, setFilePreviewTime] = useState<number | null>(null);
  const scrubbingRef = useRef(false);

  useEffect(() => {
    const endScrub = () => {
      if (!scrubbingRef.current) return;
      scrubbingRef.current = false;
      setPreview(null);
      setFilePreviewTime(null);
      onScrubEnd();
    };
    window.addEventListener("pointerup", endScrub);
    window.addEventListener("pointercancel", endScrub);
    return () => {
      window.removeEventListener("pointerup", endScrub);
      window.removeEventListener("pointercancel", endScrub);
    };
  }, [onScrubEnd]);

  useEffect(() => {
    ytLevelsRef.current = null;
    if (!youtubeId) return;
    const ac = new AbortController();
    void fetch(`/api/youtube-storyboard?videoId=${encodeURIComponent(youtubeId)}`, {
      signal: ac.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { levels?: YoutubeStoryboardLevel[]; spec?: string } | null) => {
        if (j?.levels?.length) {
          ytLevelsRef.current = j.levels;
        } else if (j?.spec) {
          ytLevelsRef.current = parseYoutubeStoryboardSpec(j.spec);
        }
      })
      .catch(() => {});
    return () => ac.abort();
  }, [youtubeId]);

  useEffect(
    () => () => {
      if (previewDebounceRef.current) {
        clearTimeout(previewDebounceRef.current);
      }
    },
    [],
  );

  const queueFilePreview = useCallback((time: number, leftPx: number) => {
    setPreview({ time, leftPx });
    const gen = ++previewSeekGenRef.current;
    if (previewDebounceRef.current) {
      clearTimeout(previewDebounceRef.current);
    }
    previewDebounceRef.current = setTimeout(() => {
      previewDebounceRef.current = null;
      if (gen !== previewSeekGenRef.current) return;
      setFilePreviewTime(time);
    }, 60);
  }, []);

  const updatePreviewAt = useCallback(
    (clientX: number) => {
      const track = trackRef.current;
      if (!track || disabled || duration <= 0) {
        setPreview(null);
        setFilePreviewTime(null);
        return;
      }
      const time = timeFromPointer(clientX, track, duration);
      const rect = track.getBoundingClientRect();
      const leftPx = Math.max(
        72,
        Math.min(rect.width - 72, clientX - rect.left),
      );

      if (youtubeId && ytLevelsRef.current?.length) {
        const tile = youtubeStoryboardTileAt(ytLevelsRef.current, time);
        if (tile) {
          setPreview({ time, leftPx, yt: tile });
          setFilePreviewTime(null);
          return;
        }
      }

      if (videoSrc) {
        if (videoSrc.startsWith("blob:")) {
          queueFilePreview(time, leftPx);
        } else {
          setPreview({ time, leftPx });
          setFilePreviewTime(null);
        }
        return;
      }

      setPreview({ time, leftPx });
      setFilePreviewTime(null);
    },
    [disabled, duration, queueFilePreview, videoSrc, youtubeId],
  );

  const onTrackPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    updatePreviewAt(e.clientX);
    if (scrubbingRef.current) {
      const track = trackRef.current;
      if (!track) return;
      const t = timeFromPointer(e.clientX, track, duration);
      onScrubChange(t);
    }
  };

  const onTrackPointerLeave = () => {
    if (!scrubbingRef.current) {
      setPreview(null);
      setFilePreviewTime(null);
    }
  };

  const beginScrub = (clientX: number) => {
    onPointerDownScrub();
    scrubbingRef.current = true;
    const track = trackRef.current;
    if (!track) return;
    onScrubChange(timeFromPointer(clientX, track, duration));
    updatePreviewAt(clientX);
  };

  const onTrackPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    beginScrub(e.clientX);
  };

  const onTrackPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (!scrubbingRef.current) return;
    scrubbingRef.current = false;
    setPreview(null);
    setFilePreviewTime(null);
    onScrubEnd();
  };

  const value = duration > 0 ? Math.min(displayTime, duration) : 0;

  return (
    <div
      ref={trackRef}
      className="watch-party-seek-track relative min-w-0"
      onPointerMove={onTrackPointerMove}
      onPointerLeave={onTrackPointerLeave}
      onPointerDown={onTrackPointerDown}
      onPointerUp={onTrackPointerUp}
    >
      {preview ? (
        <div
          className="watch-party-seek-preview pointer-events-none"
          style={{ left: preview.leftPx }}
        >
          <div
            className="watch-party-seek-preview-frame relative"
            style={{ width: PREVIEW_W, height: PREVIEW_H }}
          >
            {preview.yt ? (
              <div
                className="watch-party-seek-preview-sprite"
                style={{
                  width: preview.yt.thumbWidth,
                  height: preview.yt.thumbHeight,
                  transform: `scale(${Math.min(
                    PREVIEW_W / preview.yt.thumbWidth,
                    PREVIEW_H / preview.yt.thumbHeight,
                  )})`,
                  backgroundImage: `url(${preview.yt.imageUrl})`,
                  backgroundPosition: `-${preview.yt.offsetX}px -${preview.yt.offsetY}px`,
                }}
              />
            ) : videoSrc && filePreviewTime != null ? (
              <FileSeekPreview key={videoSrc} src={videoSrc} time={filePreviewTime} />
            ) : videoSrc ? (
              <div className="flex h-full w-full items-center justify-center bg-zinc-900 px-2 text-center text-[10px] leading-tight text-zinc-400">
                Preview
              </div>
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-zinc-900">
                <div className="h-5 w-5 animate-spin rounded-full border-2 border-zinc-600 border-t-zinc-200" />
              </div>
            )}
          </div>
          <span className="watch-party-seek-preview-time tabular-nums">
            {formatTime(preview.time)}
          </span>
        </div>
      ) : null}
      <input
        type="range"
        aria-label={seekLabel}
        disabled={disabled}
        min={0}
        max={duration > 0 ? duration : 1}
        step={0.1}
        value={value}
        onPointerDown={(e) => {
          e.stopPropagation();
          if (disabled) return;
          beginScrub(e.clientX);
        }}
        onChange={(e) => {
          const x = Number(e.target.value);
          if (Number.isFinite(x)) onScrubChange(x);
        }}
        className="watch-party-range watch-party-range--seek disabled:opacity-40"
      />
    </div>
  );
}
