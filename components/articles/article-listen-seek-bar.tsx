"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { formatMediaTime } from "@/lib/format-media-time";

export type ArticleListenSeekBarProps = {
  /** 0–1 playback position */
  progress: number;
  /** 0–1 audio loaded (optional, YouTube-style gray→light green→dark green) */
  bufferedProgress?: number | null;
  durationSec: number;
  disabled?: boolean;
  seekLabel: string;
  /** Sentence / line preview at a given 0–1 progress (hover tooltip). */
  getPreviewText?: (progress: number) => string | null;
  onScrubStart?: () => void;
  onScrubChange: (progress: number) => void;
  onScrubEnd: (progress: number) => void;
};

function progressFromPointer(
  clientX: number,
  track: HTMLDivElement,
): number {
  const rect = track.getBoundingClientRect();
  if (rect.width <= 0) return 0;
  return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
}

function truncatePreview(text: string, max = 110): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
}

export function ArticleListenSeekBar({
  progress,
  bufferedProgress = null,
  durationSec,
  disabled = false,
  seekLabel,
  getPreviewText,
  onScrubStart,
  onScrubChange,
  onScrubEnd,
}: ArticleListenSeekBarProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const scrubbingRef = useRef(false);
  const [hoverPreview, setHoverPreview] = useState<{
    progress: number;
    clientX: number;
    clientY: number;
  } | null>(null);

  useEffect(() => {
    if (!hoverPreview) return;
    const syncPreviewAnchor = () => {
      const track = trackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      setHoverPreview((prev) =>
        prev
          ? {
              ...prev,
              clientX: Math.max(
                rect.left + 56,
                Math.min(rect.right - 56, prev.clientX),
              ),
              clientY: rect.top,
            }
          : prev,
      );
    };
    window.addEventListener("scroll", syncPreviewAnchor, true);
    window.addEventListener("resize", syncPreviewAnchor);
    return () => {
      window.removeEventListener("scroll", syncPreviewAnchor, true);
      window.removeEventListener("resize", syncPreviewAnchor);
    };
  }, [hoverPreview]);

  useEffect(() => {
    const endScrub = (e: PointerEvent) => {
      if (!scrubbingRef.current) return;
      scrubbingRef.current = false;
      setHoverPreview(null);
      const track = trackRef.current;
      const p = track ? progressFromPointer(e.clientX, track) : progress;
      onScrubEnd(p);
    };
    window.addEventListener("pointerup", endScrub);
    window.addEventListener("pointercancel", endScrub);
    return () => {
      window.removeEventListener("pointerup", endScrub);
      window.removeEventListener("pointercancel", endScrub);
    };
  }, [onScrubEnd, progress]);

  const updateHover = useCallback(
    (clientX: number) => {
      const track = trackRef.current;
      if (!track || disabled) {
        setHoverPreview(null);
        return;
      }
      const p = progressFromPointer(clientX, track);
      const rect = track.getBoundingClientRect();
      setHoverPreview({
        progress: p,
        clientX: Math.max(
          rect.left + 56,
          Math.min(rect.right - 56, clientX),
        ),
        clientY: rect.top,
      });
    },
    [disabled],
  );

  const beginScrub = useCallback(
    (clientX: number) => {
      if (disabled) return;
      onScrubStart?.();
      scrubbingRef.current = true;
      const track = trackRef.current;
      if (!track) return;
      const p = progressFromPointer(clientX, track);
      onScrubChange(p);
      updateHover(clientX);
    },
    [disabled, onScrubChange, onScrubStart, updateHover],
  );

  const onTrackPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    updateHover(e.clientX);
    if (scrubbingRef.current) {
      const track = trackRef.current;
      if (!track) return;
      onScrubChange(progressFromPointer(e.clientX, track));
    }
  };

  const onTrackPointerLeave = () => {
    if (!scrubbingRef.current) setHoverPreview(null);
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
    const track = trackRef.current;
    const p = track ? progressFromPointer(e.clientX, track) : progress;
    setHoverPreview(null);
    onScrubEnd(p);
  };

  const displayProgress = Math.max(0, Math.min(1, progress));
  const displayBuffered =
    bufferedProgress != null
      ? Math.max(displayProgress, Math.min(1, bufferedProgress))
      : null;
  const previewProgress = hoverPreview?.progress ?? displayProgress;
  const previewTime = previewProgress * Math.max(durationSec, 0);
  const hoverPreviewText =
    hoverPreview && getPreviewText
      ? getPreviewText(hoverPreview.progress)?.trim() ?? ""
      : "";
  const showPreview = Boolean(
    hoverPreview && (hoverPreviewText || durationSec > 0),
  );
  const previewPortal =
    showPreview && hoverPreview && typeof document !== "undefined"
      ? createPortal(
          <div
            className="article-listen-seek-preview article-listen-seek-preview--portal pointer-events-none"
            style={{
              left: hoverPreview.clientX,
              top: hoverPreview.clientY - 10,
            }}
          >
            {hoverPreviewText ? (
              <p className="article-listen-seek-preview-text">
                {truncatePreview(hoverPreviewText)}
              </p>
            ) : null}
            <span className="article-listen-seek-preview-time tabular-nums">
              {formatMediaTime(previewTime)}
            </span>
          </div>,
          document.body,
        )
      : null;
  const trackClass =
    displayProgress > 0.002 || hoverPreview
      ? "article-listen-seek-track relative min-w-0 is-active"
      : "article-listen-seek-track relative min-w-0";

  return (
    <div
      ref={trackRef}
      className={trackClass}
      onPointerMove={onTrackPointerMove}
      onPointerLeave={onTrackPointerLeave}
      onPointerDown={onTrackPointerDown}
      onPointerUp={onTrackPointerUp}
    >
      {previewPortal}

      <div
        className="article-listen-seek-rail"
        aria-hidden
      >
        {displayBuffered != null && displayBuffered > displayProgress ? (
          <div
            className="article-listen-seek-buffered"
            style={{ width: `${displayBuffered * 100}%` }}
          />
        ) : null}
        <div
          className="article-listen-seek-fill"
          style={{ width: `${displayProgress * 100}%` }}
        />
        <div
          className="article-listen-seek-thumb"
          style={{ left: `${displayProgress * 100}%` }}
        />
      </div>

      <input
        type="range"
        aria-label={seekLabel}
        disabled={disabled}
        min={0}
        max={1000}
        step={1}
        value={Math.round(displayProgress * 1000)}
        onPointerDown={(e) => {
          e.stopPropagation();
          beginScrub(e.clientX);
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          if (!scrubbingRef.current) return;
          scrubbingRef.current = false;
          const track = trackRef.current;
          const p = track ? progressFromPointer(e.clientX, track) : progress;
          setHoverPreview(null);
          onScrubEnd(p);
        }}
        onChange={(e) => {
          const p = Number(e.target.value) / 1000;
          if (Number.isFinite(p)) onScrubChange(p);
        }}
        className="article-listen-range article-listen-range--seek disabled:opacity-40"
      />
    </div>
  );
}
