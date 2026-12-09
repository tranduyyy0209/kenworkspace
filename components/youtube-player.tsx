"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { readVideoResume, saveVideoResume } from "@/lib/yt-resume";
import { addYoutubeWatchMinute } from "@/components/daily-tasks/daily-tasks-auto-detect";
import { hasEnglishCaptions } from "@/lib/yt-english-captions";
import {
  FastForward, Maximize2, Minimize2, Pause, Play, Rewind, Volume2, VolumeX, X,
  Subtitles, Settings, ListPlus, UserPlus, UserCheck, Loader2,
} from "lucide-react";
import {
  loadYoutubeIframeApi,
  YT_STATE_BUFFERING,
  YT_STATE_ENDED,
  YT_STATE_PLAYING,
  type YtPlayerApi,
} from "@/lib/youtube-watch";
import {
  isSoftPaused,
  releaseSoftPause,
  resumeYoutube,
  softPauseYoutube,
} from "@/lib/youtube-soft-pause";
import { useYTPlayer } from "@/lib/yt-player-context";

const SPEED_OPTIONS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

function getDocumentFullscreenElement(): Element | null {
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
    mozFullScreenElement?: Element | null;
  };
  return (
    document.fullscreenElement ??
    doc.webkitFullscreenElement ??
    doc.mozFullScreenElement ??
    null
  );
}

/** Crop YouTube iframe letterboxing (same idea as watch-party cover fit). */
function youtubeEmbedCoverScale(width: number, height: number): number {
  if (width <= 0 || height <= 0) return 1.35;
  const videoAspect = 16 / 9;
  const containerAspect = width / height;
  const aspectScale =
    containerAspect > videoAspect
      ? containerAspect / videoAspect
      : videoAspect / containerAspect;
  // Extra headroom for YouTube's internal bars (watch party uses ~1.35 on 16:9).
  return Math.min(Math.max(aspectScale * 1.12, 1.2), 2.2);
}

function fmt(s: number) {
  if (!isFinite(s) || s < 0) return "0:00";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  return `${m}:${String(sec).padStart(2, "0")}`;
}

type Props = {
  videoId: string;
  title?: string;
  channelId?: string;
  channelTitle?: string;
  publishedAt?: string;
  /** True when the user already subscribes to this channel — hides the Follow button. */
  isSubscribedToChannel?: boolean;
  /** True while a follow request is in flight for this exact channel. */
  followingChannel?: boolean;
  onClose: () => void;
  onAddToPlaylist?: () => void;
  onFollowChannel?: (channelId: string) => void;
};

export function YouTubePlayer({
  videoId,
  title,
  channelId,
  channelTitle,
  isSubscribedToChannel,
  followingChannel,
  onClose,
  onAddToPlaylist,
  onFollowChannel,
}: Props) {
  const {
    playbackState,
    updatePlaybackState,
    latestCurrentTimeRef,
    activePlayerRef,
    setMainPlayerActive,
    next,
  } = useYTPlayer();

  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YtPlayerApi | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const scrubRef = useRef(false);
  const [ready, setReady] = useState(false);
  /** YouTube IFrame error code (2, 5, 100, 101, 150…) for the current video. */
  const [errorCode, setErrorCode] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [scrubTime, setScrubTime] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [isLive, setIsLive] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [ccEnabled, setCcEnabled] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  /** Fullscreen + playing + mouse still: the control bar and close button fade out. */
  const [controlsIdle, setControlsIdle] = useState(false);
  const idleTimerRef = useRef<number | null>(null);
  const overControlsRef = useRef(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const videoIdRef = useRef(videoId);
  videoIdRef.current = videoId;
  const lastResumeSaveRef = useRef(0);

  // Register as the active player owner for the lifetime of this component
  useEffect(() => {
    setMainPlayerActive(true);
    return () => {
      // Save final position to context before handing back to dock
      try {
        const finalTime = playerRef.current?.getCurrentTime() ?? latestCurrentTimeRef.current;
        if (playerRef.current) {
          saveVideoResume(videoIdRef.current, finalTime, playerRef.current.getDuration());
          releaseSoftPause(playerRef.current);
        }
        updatePlaybackState({ currentTime: finalTime, playing: false, ready: false });
      } catch { /* ignore */ }
      activePlayerRef.current = null;
      setMainPlayerActive(false);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Build player — seek to where the dock (or previous instance) left off
  useEffect(() => {
    let cancelled = false;
    const host = containerRef.current;
    if (!host) return;

    setErrorCode(null);
    // Resume where the dock (same video) left off, else where this video was
    // last stopped (lib/yt-resume).
    const handoffTime = latestCurrentTimeRef.current;
    const resumeTime = handoffTime > 2 ? handoffTime : readVideoResume(videoId);

    loadYoutubeIframeApi().then(() => {
      if (cancelled || !window.YT?.Player) return;

      const player = new window.YT.Player(host, {
        videoId,
        width: "100%",
        height: "100%",
        playerVars: {
          controls: 0,
          modestbranding: 1,
          rel: 0,
          iv_load_policy: 3,
          disablekb: 1,
          fs: 0,
          autoplay: 1,
          /** Required on iOS Safari — without it embed often stays black / audio-only. */
          playsinline: 1,
          ...(typeof window !== "undefined"
            ? { origin: window.location.origin }
            : {}),
        },
        events: {
          onError: (e) => {
            if (cancelled) return;
            setErrorCode(e.data);
            setReady(true);
            setPlaying(false);
            updatePlaybackState({ playing: false });
          },
          onReady: (e) => {
            if (cancelled) return;
            playerRef.current = e.target;
            activePlayerRef.current = e.target; // This player now owns the activePlayerRef

            // Seamless handoff: seek to where the dock was playing
            if (resumeTime > 2) {
              try { e.target.seekTo(resumeTime, true); } catch { /* ignore */ }
            }

            const d = e.target.getDuration();
            const live = !isFinite(d) || d <= 0;
            setIsLive(live);
            if (!live) {
              setDuration(d);
              updatePlaybackState({ ready: true, isLive: false, duration: d });
            } else {
              updatePlaybackState({ ready: true, isLive: true });
            }
            setReady(true);
            e.target.playVideo();
          },
          onStateChange: (e) => {
            if (cancelled) return;
            if (e.data === YT_STATE_ENDED) {
              saveVideoResume(videoId, 0, 0);
              releaseSoftPause(e.target);
              setPlaying(false);
              updatePlaybackState({ playing: false });
              next();
              return;
            }
            if (isSoftPaused(e.target)) {
              setPlaying(false);
              updatePlaybackState({ playing: false });
              return;
            }
            const isPlaying = e.data === YT_STATE_PLAYING || e.data === YT_STATE_BUFFERING;
            setPlaying(isPlaying);
            updatePlaybackState({ playing: isPlaying });
            try {
              const d = e.target.getDuration();
              if (isFinite(d) && d > 0) {
                setDuration(d);
                setIsLive(false);
                updatePlaybackState({ duration: d, isLive: false });
              } else {
                setIsLive(true);
                updatePlaybackState({ isLive: true });
              }
            } catch { /* ignore */ }
          },
        },
      });

      playerRef.current = player;
    });

    return () => {
      cancelled = true;
      if (playerRef.current) {
        try {
          saveVideoResume(videoId, playerRef.current.getCurrentTime(), playerRef.current.getDuration());
        } catch { /* player not ready */ }
        releaseSoftPause(playerRef.current);
      }
      try { playerRef.current?.destroy(); } catch { /* ignore */ }
      playerRef.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId]);

  // Tick: push currentTime to shared context so dock seek bar stays in sync
  useEffect(() => {
    tickRef.current = setInterval(() => {
      if (scrubRef.current) return;
      const p = playerRef.current;
      if (!p) return;
      try {
        const t = p.getCurrentTime();
        setCurrentTime(t);
        updatePlaybackState({ currentTime: t });
        const d = p.getDuration();
        // Remember the position every ~5 s (also covers closing the tab).
        // Skip the first seconds so a not-yet-seeked player never wipes the saved spot.
        if (t >= 5 && Date.now() - lastResumeSaveRef.current > 5000) {
          lastResumeSaveRef.current = Date.now();
          saveVideoResume(videoIdRef.current, t, d);
        }
        if (isFinite(d) && d > 0) {
          setDuration(d);
          updatePlaybackState({ duration: d });
        }
      } catch { /* ignore */ }
    }, 250);
    return () => { if (tickRef.current) clearInterval(tickRef.current); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Daily "English video" task: one minute per 60 s actually played on
  // /videos, only for videos with English captions (paused, buffering or
  // errored time does not count).
  useEffect(() => {
    let playedSec = 0;
    const id = setInterval(() => {
      const p = playerRef.current;
      if (!p) return;
      try {
        if (p.getPlayerState() !== YT_STATE_PLAYING || isSoftPaused(p)) return;
        if (!hasEnglishCaptions(videoIdRef.current)) return;
      } catch {
        return;
      }
      playedSec += 1;
      if (playedSec >= 60) {
        playedSec = 0;
        addYoutubeWatchMinute();
      }
    }, 1000);
    return () => clearInterval(id);
  }, []);

  // Keep local currentTime in sync with shared state (e.g. dock sought while main is playing)
  useEffect(() => {
    if (scrubRef.current) return;
    const diff = Math.abs(playbackState.currentTime - currentTime);
    // Only snap if dock sought more than 2 s away (avoid fighting the ticker)
    if (diff > 2) {
      setCurrentTime(playbackState.currentTime);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playbackState.currentTime]);

  const togglePlay = useCallback(() => {
    const p = playerRef.current;
    if (!p) return;
    try {
      if (isSoftPaused(p)) {
        resumeYoutube(p);
        setPlaying(true);
        updatePlaybackState({ playing: true });
      } else if (
        p.getPlayerState() === YT_STATE_PLAYING ||
        p.getPlayerState() === YT_STATE_BUFFERING
      ) {
        softPauseYoutube(p);
        setPlaying(false);
        updatePlaybackState({ playing: false });
      } else {
        resumeYoutube(p);
      }
    } catch { /* ignore */ }
  }, [updatePlaybackState]);

  const skip = useCallback((delta: number) => {
    const p = playerRef.current;
    if (!p) return;
    try { p.seekTo(Math.max(0, p.getCurrentTime() + delta), true); } catch { /* ignore */ }
  }, []);

  const handleVolumeChange = useCallback((v: number) => {
    setVolume(v);
    setMuted(v === 0);
    try { playerRef.current?.setVolume(Math.round(v * 100)); } catch { /* ignore */ }
  }, []);

  const toggleMute = useCallback(() => {
    const next = !muted;
    setMuted(next);
    try { playerRef.current?.setVolume(next ? 0 : Math.round(volume * 100)); } catch { /* ignore */ }
  }, [muted, volume]);

  const handleSpeedChange = useCallback((rate: number) => {
    setSpeed(rate);
    setShowSettings(false);
    try { playerRef.current?.setPlaybackRate(rate); } catch { /* ignore */ }
  }, []);

  const toggleCc = useCallback(() => {
    const p = playerRef.current;
    if (!p) return;
    try {
      if (ccEnabled) {
        p.unloadModule("captions");
      } else {
        p.loadModule("captions");
        p.setOption("captions", "track", { languageCode: "en" });
      }
      setCcEnabled((v) => !v);
    } catch { /* ignore */ }
  }, [ccEnabled]);

  const toggleFullscreen = useCallback(() => {
    const el = wrapperRef.current;
    if (!el) return;

    if (getDocumentFullscreenElement() === el) {
      const doc = document as Document & {
        webkitExitFullscreen?: () => Promise<void>;
        mozCancelFullScreen?: () => void;
      };
      if (doc.webkitExitFullscreen) void doc.webkitExitFullscreen();
      else if (doc.mozCancelFullScreen) doc.mozCancelFullScreen();
      else void document.exitFullscreen();
      return;
    }

    void (async () => {
      const node = el as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void>;
        mozRequestFullScreen?: () => void;
      };
      let entered = false;
      try {
        if (node.requestFullscreen) {
          await node.requestFullscreen();
          entered = true;
        } else if (node.webkitRequestFullscreen) {
          await node.webkitRequestFullscreen();
          entered = true;
        } else if (node.mozRequestFullScreen) {
          node.mozRequestFullScreen();
          entered = true;
        }
      } catch {
        /* iOS rejects div fullscreen — fall through */
      }

      if (entered && !getDocumentFullscreenElement()) {
        entered = false;
      }

      if (!entered) {
        const iframe = containerRef.current?.querySelector("iframe") as
          | (HTMLIFrameElement & { webkitRequestFullscreen?: () => Promise<void> })
          | null;
        if (iframe?.webkitRequestFullscreen) {
          void iframe.webkitRequestFullscreen();
        }
      }
    })();
  }, []);

  useEffect(() => {
    const syncFs = () => {
      const el = wrapperRef.current;
      setFullscreen(Boolean(el && getDocumentFullscreenElement() === el));
    };
    document.addEventListener("fullscreenchange", syncFs);
    document.addEventListener("webkitfullscreenchange", syncFs);
    document.addEventListener("mozfullscreenchange", syncFs);
    syncFs();
    return () => {
      document.removeEventListener("fullscreenchange", syncFs);
      document.removeEventListener("webkitfullscreenchange", syncFs);
      document.removeEventListener("mozfullscreenchange", syncFs);
    };
  }, []);

  const canIdle = fullscreen && playing && !showSettings;
  /** Show the controls now; hide them again after a few still seconds (fullscreen, playing). */
  const wakeControls = useCallback(() => {
    setControlsIdle(false);
    if (idleTimerRef.current != null) window.clearTimeout(idleTimerRef.current);
    idleTimerRef.current = null;
    if (!canIdle) return;
    idleTimerRef.current = window.setTimeout(() => {
      if (!overControlsRef.current) setControlsIdle(true);
    }, 2500);
  }, [canIdle]);
  useEffect(() => {
    wakeControls();
    return () => {
      if (idleTimerRef.current != null) window.clearTimeout(idleTimerRef.current);
    };
  }, [wakeControls]);

  /** Keep IFrame API player sized to the video area; zoom in fullscreen to crop black bars. */
  useEffect(() => {
    if (!ready) return;
    const host = containerRef.current;
    const player = playerRef.current;
    const stage = wrapperRef.current;
    if (!host || !player) return;
    const sync = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (w <= 0 || h <= 0) return;
      try {
        player.setSize?.(w, h);
      } catch {
        /* ignore */
      }
      const isStageFullscreen = Boolean(stage && getDocumentFullscreenElement() === stage);
      if (isStageFullscreen) {
        host.style.setProperty("--yt-cover-scale", String(youtubeEmbedCoverScale(w, h)));
      } else {
        host.style.removeProperty("--yt-cover-scale");
      }
    };
    const syncAfterLayout = () => {
      requestAnimationFrame(() => {
        requestAnimationFrame(sync);
      });
    };
    sync();
    const ro = new ResizeObserver(syncAfterLayout);
    ro.observe(host);
    if (stage) ro.observe(stage);
    document.addEventListener("fullscreenchange", syncAfterLayout);
    document.addEventListener("webkitfullscreenchange", syncAfterLayout);
    document.addEventListener("mozfullscreenchange", syncAfterLayout);
    return () => {
      ro.disconnect();
      document.removeEventListener("fullscreenchange", syncAfterLayout);
      document.removeEventListener("webkitfullscreenchange", syncAfterLayout);
      document.removeEventListener("mozfullscreenchange", syncAfterLayout);
    };
  }, [ready, fullscreen]);

  const durationSafe = duration > 0 ? duration : 1;
  const displayTime = scrubRef.current ? scrubTime : currentTime;

  return (
    <div
      ref={wrapperRef}
      className={`youtube-app-player-stage flex flex-col w-full h-full bg-black rounded-xl overflow-hidden${
        controlsIdle && canIdle ? " is-idle" : ""
      }`}
      onMouseMove={wakeControls}
      onPointerDown={wakeControls}
    >
      {/* Player area */}
      <div className="youtube-app-player-area relative flex-1 min-h-0 bg-black">
        {/* YouTube iframe target — class fills IFrame API wrapper + iframe (mobile WebKit). */}
        <div
          ref={containerRef}
          className="youtube-app-player-host absolute inset-0 h-full w-full"
        />

        {/* Loading overlay */}
        {!ready && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-black">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-zinc-600 border-t-white" />
          </div>
        )}

        {/* YouTube refused to play this video here */}
        {errorCode != null && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black px-6 text-center">
            <p className="max-w-md text-sm font-semibold text-white">
              {errorCode === 100
                ? "This video was removed or made private."
                : errorCode === 101 || errorCode === 150 || errorCode === 152 || errorCode === 153
                  ? "The owner doesn't allow this video to play outside YouTube."
                  : "YouTube couldn't play this video here."}
            </p>
            {errorCode !== 100 && (
              <p className="max-w-md text-xs text-zinc-400">The transcript and saved words still work alongside it.</p>
            )}
            <a
              href={`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}${
                readVideoResume(videoId) > 0 ? `&t=${Math.floor(readVideoResume(videoId))}s` : ""
              }`}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full bg-white px-4 py-2 text-xs font-semibold text-zinc-900 hover:bg-zinc-200"
            >
              Watch on YouTube
            </a>
          </div>
        )}

        {/* Close button */}
        <button
          onClick={onClose}
          className="youtube-app-player-close absolute top-3 right-3 z-20 rounded-full bg-black/60 p-1.5 text-white hover:bg-black/80 transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Controls bar */}
      <div
        className="youtube-app-player-controls shrink-0 bg-zinc-900 border-t border-zinc-800 px-3 py-2 flex flex-col gap-1.5"
        onMouseEnter={() => {
          overControlsRef.current = true;
        }}
        onMouseLeave={() => {
          overControlsRef.current = false;
        }}
      >
        {/* Seek bar (hidden for live streams) */}
        {isLive && errorCode == null ? (
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold bg-red-600 text-white">
              <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse inline-block" />
              LIVE
            </span>
            <div className="flex-1 h-1 rounded-full bg-zinc-700">
              <div className="h-full w-full rounded-full bg-red-600 animate-pulse" />
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <span className="tabular-nums text-[10px] text-zinc-400 shrink-0 w-10 text-right">
              {fmt(displayTime)}
            </span>
            <input
              type="range"
              className="youtube-app-range youtube-app-range--seek"
              min={0}
              max={durationSafe}
              step={0.1}
              value={Math.min(displayTime, durationSafe)}
              onPointerDown={() => {
                scrubRef.current = true;
                setScrubTime(currentTime);
              }}
              onChange={(e) => {
                setScrubTime(Number(e.target.value));
              }}
              onPointerUp={(e) => {
                const t = Number((e.target as HTMLInputElement).value);
                scrubRef.current = false;
                try { playerRef.current?.seekTo(t, true); } catch { /* ignore */ }
                setCurrentTime(t);
                updatePlaybackState({ currentTime: t }); // sync dock immediately
              }}
              disabled={!ready || durationSafe <= 1}
            />
            <span className="tabular-nums text-[10px] text-zinc-400 shrink-0 w-10">
              {fmt(duration)}
            </span>
          </div>
        )}

        {/* Buttons row — wrap on narrow phones / split view */}
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
          {/* Rewind (hidden for live) */}
          {!isLive && (
            <button
              onClick={() => skip(-10)}
              disabled={!ready}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700 disabled:opacity-40 transition-colors"
              title="-10s"
            >
              <Rewind className="h-3.5 w-3.5" />
            </button>
          )}

          {/* Play / Pause */}
          <button
            onClick={togglePlay}
            disabled={!ready}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700 disabled:opacity-40 transition-colors"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>

          {/* Forward (hidden for live) */}
          {!isLive && (
            <button
              onClick={() => skip(10)}
              disabled={!ready}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700 disabled:opacity-40 transition-colors"
              title="+10s"
            >
              <FastForward className="h-3.5 w-3.5" />
            </button>
          )}

          {/* Volume */}
          <button
            onClick={toggleMute}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700 transition-colors"
          >
            {muted || volume === 0 ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
          <input
            type="range"
            className="youtube-app-range youtube-app-range--volume hidden min-[380px]:block"
            min={0}
            max={1}
            step={0.02}
            value={muted ? 0 : volume}
            onChange={(e) => handleVolumeChange(Number(e.target.value))}
          />

          {/* Spacer */}
          <div className="flex-1" />

          {/* Follow channel — only shown when we have a channelId and the user
              isn't already subscribed. */}
          {channelId && onFollowChannel && !isSubscribedToChannel && (
            <button
              onClick={() => onFollowChannel(channelId)}
              disabled={followingChannel}
              title={`Follow ${channelTitle ?? "channel"}`}
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-red-500/70 bg-red-600/90 px-2 text-[10px] font-bold text-white hover:bg-red-600 disabled:opacity-60 transition-colors"
            >
              {followingChannel ? <Loader2 className="h-3 w-3 animate-spin" /> : <UserPlus className="h-3 w-3" />}
              Follow
            </button>
          )}
          {channelId && isSubscribedToChannel && (
            <span
              title="Already following"
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-emerald-700 bg-emerald-900/50 px-2 text-[10px] font-bold text-emerald-200"
            >
              <UserCheck className="h-3 w-3" />
              Following
            </span>
          )}

          {/* Add to my playlist */}
          {onAddToPlaylist && (
            <button
              onClick={onAddToPlaylist}
              title="Add to my playlist"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700 transition-colors"
            >
              <ListPlus className="h-3.5 w-3.5" />
            </button>
          )}

          {/* CC */}
          <button
            onClick={toggleCc}
            disabled={!ready}
            title="Subtitles"
            className={`inline-flex h-7 items-center justify-center gap-1 rounded-lg border px-2 text-[10px] font-bold transition-colors disabled:opacity-40 ${
              ccEnabled
                ? "border-white bg-white text-zinc-900"
                : "border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700"
            }`}
          >
            <Subtitles className="h-3.5 w-3.5" />
          </button>

          {/* Settings (speed) */}
          <div className="relative">
            <button
              onClick={() => setShowSettings((v) => !v)}
              disabled={!ready}
              title="Settings"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700 disabled:opacity-40 transition-colors"
            >
              <Settings className="h-3.5 w-3.5" />
            </button>

            {showSettings && (
              <div
                className="absolute bottom-9 right-0 z-30 w-[min(13rem,calc(100vw-2rem))] max-sm:left-0 max-sm:right-auto rounded-xl border border-zinc-700 bg-zinc-900 shadow-2xl overflow-hidden"
                onMouseLeave={() => setShowSettings(false)}
              >
                <div className="px-3 py-2 border-b border-zinc-700">
                  <p className="text-[10px] font-semibold text-zinc-400 uppercase tracking-wide mb-1.5">Speed</p>
                  <div className="flex flex-wrap gap-1">
                    {SPEED_OPTIONS.map((r) => (
                      <button
                        key={r}
                        onClick={() => handleSpeedChange(r)}
                        className={`rounded px-2 py-0.5 text-[10px] font-medium transition-colors ${
                          speed === r
                            ? "bg-white text-zinc-900"
                            : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                        }`}
                      >
                        {r === 1 ? "Normal" : `${r}×`}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Fullscreen */}
          <button
            onClick={toggleFullscreen}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700 transition-colors"
            title={fullscreen ? "Exit fullscreen" : "Fullscreen"}
          >
            {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
    </div>
  );
}
