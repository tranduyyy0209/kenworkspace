"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchVideoResume, readVideoResume, saveVideoResume } from "@/lib/yt-resume";
import { addYoutubeWatchMinute } from "@/components/daily-tasks/daily-tasks-auto-detect";
import {
  FastForward, Maximize2, Minimize2, Pause, Play, Rewind, Volume2, VolumeX, X,
  Subtitles, Settings, ListPlus, UserPlus, UserCheck, Loader2,
} from "lucide-react";
import {
  applyYoutubeCaptionsPreference,
  loadYoutubeIframeApi,
  YT_STATE_BUFFERING,
  YT_STATE_ENDED,
  YT_STATE_PAUSED,
  YT_STATE_PLAYING,
  type YtPlayerApi,
} from "@/lib/youtube-watch";
import {
  isSoftPaused,
  releaseSoftPause,
  resumeYoutube,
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
  /** Phone turned sideways: fill the screen (like the YouTube app). Only for the visible player. */
  autoFullscreenOnRotate?: boolean;
};

export function YouTubePlayer({
  videoId,
  title: _title,
  channelId,
  channelTitle,
  isSubscribedToChannel,
  followingChannel,
  onClose,
  onAddToPlaylist,
  onFollowChannel,
  autoFullscreenOnRotate = false,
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
  /** Real Fullscreen API on the stage element. */
  const [nativeFs, setNativeFs] = useState(false);
  /** iPhone fallback: no Fullscreen API for divs, so pin the stage over the viewport with CSS. */
  const [pseudoFs, setPseudoFs] = useState(false);
  const fullscreen = nativeFs || pseudoFs;
  /** Controls were hidden when this tap started: the tap only brings them back. */
  const tapWasIdleRef = useRef(false);
  /** Last pointer on the video was a finger (touch taps toggle the bar instead of pausing). */
  const tapIsTouchRef = useRef(false);
  const [isLive, setIsLive] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [ccEnabled, setCcEnabled] = useState(false);
  /** Captions stay off unless the user turns them on (YouTube auto-shows them on some clips). */
  const ccEnabledRef = useRef(false);
  /** CC was just switched on before YouTube knew the video's tracks: pick one once it does. */
  const ccPickPendingRef = useRef(false);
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
          saveVideoResume(videoIdRef.current, finalTime, playerRef.current.getDuration(), true);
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
    // last stopped on any device (lib/yt-resume: newest of local and server).
    const handoffTime = latestCurrentTimeRef.current;
    let resumeTime = handoffTime > 2 ? handoffTime : readVideoResume(videoId);
    const resumeReady: Promise<void> =
      handoffTime > 2
        ? Promise.resolve()
        : fetchVideoResume(videoId).then((t) => { resumeTime = t; });

    let captionsSettled = false;
    /**
     * Times captions were switched back off after YouTube turned them on itself.
     * Capped: on some phones (e.g. "always show captions" in iOS settings)
     * YouTube turns them on again after every switch-off, and answering each
     * one loops forever and leaves the video stuck and laggy.
     */
    let autoHides = 0;
    let lastAutoHide = 0;
    const hideCaptionsUnlessWanted = (p: YtPlayerApi) => {
      if (ccEnabledRef.current) return;
      applyYoutubeCaptionsPreference(p, false);
    };

    Promise.all([loadYoutubeIframeApi(), resumeReady]).then(() => {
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
            hideCaptionsUnlessWanted(e.target);
            e.target.playVideo();
          },
          // YouTube (re)loads the captions module on its own, e.g. with the
          // account's "always show captions": put it back to the button's state.
          // Guarded so our own load/unload does not loop back here.
          onApiChange: (e) => {
            if (cancelled) return;
            let track: unknown = null;
            try { track = e.target.getOption?.("captions", "track"); } catch { /* ignore */ }
            const showing = Boolean((track as { languageCode?: string } | null)?.languageCode);
            if (!ccEnabledRef.current && showing) {
              const now = Date.now();
              if (autoHides < 3 && now - lastAutoHide > 1500) {
                autoHides += 1;
                lastAutoHide = now;
                hideCaptionsUnlessWanted(e.target);
              }
            } else if (ccEnabledRef.current && !showing && ccPickPendingRef.current) {
              // Module just finished loading after the button: now the track list is known.
              ccPickPendingRef.current = false;
              applyYoutubeCaptionsPreference(e.target, true);
            }
          },
          onStateChange: (e) => {
            if (cancelled) return;
            if (e.data === YT_STATE_ENDED) {
              // Watched to the end: start over next time, on every device.
              try {
                const dEnd = e.target.getDuration();
                saveVideoResume(videoId, dEnd, dEnd, true);
              } catch { /* ignore */ }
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
            if (e.data === YT_STATE_PAUSED) {
              // Paused: send the spot to the server now so another device can pick it up.
              try { saveVideoResume(videoId, e.target.getCurrentTime(), e.target.getDuration(), true); } catch { /* ignore */ }
            }
            const isPlaying = e.data === YT_STATE_PLAYING || e.data === YT_STATE_BUFFERING;
            // The captions module loads once playback starts: switch it off then.
            if (e.data === YT_STATE_PLAYING && !captionsSettled) {
              captionsSettled = true;
              hideCaptionsUnlessWanted(e.target);
            }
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
          saveVideoResume(videoId, playerRef.current.getCurrentTime(), playerRef.current.getDuration(), true);
        } catch { /* player not ready */ }
        releaseSoftPause(playerRef.current);
      }
      try { playerRef.current?.destroy(); } catch { /* ignore */ }
      playerRef.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId]);

  // Tab hidden / phone locked / page closing: send the spot to the server now,
  // so opening the clip on another device resumes right here.
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState !== "hidden") return;
      const p = playerRef.current;
      if (!p) return;
      try { saveVideoResume(videoIdRef.current, p.getCurrentTime(), p.getDuration(), true); } catch { /* ignore */ }
    };
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", flush);
      window.removeEventListener("pagehide", flush);
    };
  }, []);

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
  // /videos, any language (paused, buffering or errored time does not count).
  useEffect(() => {
    let playedSec = 0;
    const id = setInterval(() => {
      const p = playerRef.current;
      if (!p) return;
      try {
        if (p.getPlayerState() !== YT_STATE_PLAYING || isSoftPaused(p)) return;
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
        // Real pause: the old seek-loop "soft pause" left YouTube's loading spinner spinning forever.
        p.pauseVideo();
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
    const next = !ccEnabledRef.current;
    ccEnabledRef.current = next;
    setCcEnabled(next);
    ccPickPendingRef.current = next;
    applyYoutubeCaptionsPreference(p, next);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const el = wrapperRef.current;
    if (!el) return;

    if (pseudoFs) {
      autoFsRef.current = false;
      setPseudoFs(false);
      return;
    }

    if (getDocumentFullscreenElement() === el) {
      try {
        screen.orientation?.unlock?.();
      } catch {
        /* ignore */
      }
      const doc = document as Document & {
        webkitExitFullscreen?: () => Promise<void>;
        mozCancelFullScreen?: () => void;
      };
      if (doc.webkitExitFullscreen) void doc.webkitExitFullscreen();
      else if (doc.mozCancelFullScreen) doc.mozCancelFullScreen();
      else void document.exitFullscreen();
      return;
    }

    // Phone held upright: go landscape like the YouTube app.
    const phonePortrait =
      typeof window !== "undefined" &&
      window.matchMedia("(pointer: coarse) and (orientation: portrait)").matches;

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

      if (entered && phonePortrait) {
        // Android Chrome: lock the screen sideways. Where that's refused, leave
        // native fullscreen and turn the player 90° with CSS instead.
        let locked = false;
        try {
          const orientation = screen.orientation as ScreenOrientation & {
            lock?: (o: string) => Promise<void>;
          };
          if (orientation?.lock) {
            await orientation.lock("landscape");
            locked = true;
          }
        } catch {
          /* not allowed */
        }
        if (!locked) {
          try {
            await document.exitFullscreen();
          } catch {
            /* ignore */
          }
          entered = false;
        }
      }

      // iPhone Safari: no Fullscreen API outside <video> — fill the viewport with CSS instead.
      if (!entered) setPseudoFs(true);
    })();
  }, [pseudoFs]);

  /** Phone rotated to landscape → fill the screen; back to portrait → leave (if we entered it). */
  const autoFsRef = useRef(false);
  useEffect(() => {
    if (!autoFullscreenOnRotate || typeof window === "undefined") return;
    const mq = window.matchMedia("(pointer: coarse) and (orientation: landscape) and (max-height: 540px)");
    const apply = () => {
      if (mq.matches) {
        if (!getDocumentFullscreenElement()) {
          autoFsRef.current = true;
          setPseudoFs(true);
        }
      } else if (autoFsRef.current) {
        autoFsRef.current = false;
        setPseudoFs(false);
      }
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [autoFullscreenOnRotate]);

  /** Pseudo fullscreen: lock page scroll, Escape leaves it. */
  useEffect(() => {
    if (!pseudoFs) return;
    const html = document.documentElement;
    const prevOverflow = html.style.overflow;
    html.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPseudoFs(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      html.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [pseudoFs]);

  useEffect(() => {
    const syncFs = () => {
      const el = wrapperRef.current;
      setNativeFs(Boolean(el && getDocumentFullscreenElement() === el));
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

  /**
   * YouTube keyboard shortcuts: Space/K play-pause, ←/→ 5 s, J/L 10 s, ↑/↓ volume,
   * M mute, F fullscreen, C captions, 0–9 jump to 0–90 %, Home/End,
   * Shift+> / Shift+< speed, , / . one frame (paused). Ignored while typing.
   */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.isContentEditable || t.closest("input, textarea, select, [contenteditable='true']"))
      ) {
        return;
      }
      const p = playerRef.current;
      if (!p) return;
      const key = e.key;
      const seekTo = (sec: number) => {
        const d = p.getDuration();
        const max = isFinite(d) && d > 0 ? d - 0.5 : sec;
        try { p.seekTo(Math.min(Math.max(0, sec), max), true); } catch { /* ignore */ }
        setCurrentTime(Math.max(0, sec));
      };
      const stepSpeed = (dir: 1 | -1) => {
        const i = SPEED_OPTIONS.indexOf(speed);
        const next = SPEED_OPTIONS[Math.min(SPEED_OPTIONS.length - 1, Math.max(0, (i < 0 ? 3 : i) + dir))];
        setSpeed(next);
        try { p.setPlaybackRate(next); } catch { /* ignore */ }
      };

      if (key === " " || key === "Spacebar" || key === "k" || key === "K") {
        if (e.repeat) { e.preventDefault(); return; }
        togglePlay();
      } else if (key === "ArrowLeft") skip(-5);
      else if (key === "ArrowRight") skip(5);
      else if (key === "j" || key === "J") skip(-10);
      else if (key === "l" || key === "L") skip(10);
      else if (key === "ArrowUp" || key === "ArrowDown") {
        const base = muted ? 0 : volume;
        const v = Math.round(Math.min(1, Math.max(0, base + (key === "ArrowUp" ? 0.05 : -0.05))) * 100) / 100;
        handleVolumeChange(v);
      } else if (key === "m" || key === "M") toggleMute();
      else if (key === "f" || key === "F") toggleFullscreen();
      else if (key === "c" || key === "C") toggleCc();
      else if (key === "Home") seekTo(0);
      else if (key === "End") seekTo(p.getDuration());
      else if (/^[0-9]$/.test(key)) {
        const d = p.getDuration();
        if (!isFinite(d) || d <= 0) return;
        seekTo((Number(key) / 10) * d);
      } else if (key === ">" || (e.shiftKey && key === ".")) stepSpeed(1);
      else if (key === "<" || (e.shiftKey && key === ",")) stepSpeed(-1);
      else if ((key === "." || key === ",") && !playing) {
        seekTo(p.getCurrentTime() + (key === "." ? 1 / 30 : -1 / 30));
      } else return;

      e.preventDefault();
      wakeControls();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [togglePlay, skip, wakeControls, muted, volume, handleVolumeChange, toggleMute, toggleFullscreen, toggleCc, speed, playing]);

  /** Keep IFrame API player sized to the video area. Fullscreen shows the whole frame
   *  (black bars rather than zooming in: zooming cut off the sides of screen recordings). */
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
  }, [ready, fullscreen, pseudoFs]);

  const durationSafe = duration > 0 ? duration : 1;
  const displayTime = scrubRef.current ? scrubTime : currentTime;

  return (
    <div
      ref={wrapperRef}
      className={`youtube-app-player-stage flex flex-col w-full h-full bg-black rounded-xl overflow-hidden${
        controlsIdle && fullscreen ? " is-idle" : ""
      }${pseudoFs ? " is-pseudo-fs" : ""}`}
      // Real mouse only: phones fire a synthetic mousemove after every tap,
      // which would bring the bar straight back.
      onPointerMove={(e) => {
        if (e.pointerType === "mouse") wakeControls();
      }}
      onPointerDown={(e) => {
        // A finger on the video while the bar shows is a "hide" tap (handled on
        // click): waking here would flash the bar first.
        const t = e.target as HTMLElement;
        if (
          e.pointerType !== "mouse" &&
          fullscreen &&
          !controlsIdle &&
          t.closest(".youtube-app-player-area") &&
          !t.closest("button, a")
        ) {
          return;
        }
        wakeControls();
      }}
    >
      {/* Player area */}
      <div
        className="youtube-app-player-area relative flex-1 min-h-0 bg-black"
        onPointerDown={(e) => {
          tapWasIdleRef.current = controlsIdle && fullscreen;
          tapIsTouchRef.current = e.pointerType !== "mouse";
        }}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("button, a")) return;
          // Hidden bar: the tap only brings it back.
          if (tapWasIdleRef.current || !ready || errorCode != null) return;
          // Phone in fullscreen: tap hides the bar at once (like the YouTube app),
          // so it never sits over the subtitles. Play/pause stays on its button.
          if (fullscreen && tapIsTouchRef.current) {
            if (idleTimerRef.current != null) window.clearTimeout(idleTimerRef.current);
            idleTimerRef.current = null;
            setControlsIdle(true);
            return;
          }
          // Mouse: click the video to play/pause.
          togglePlay();
        }}
      >
        {/* YouTube iframe target — class fills IFrame API wrapper + iframe (mobile WebKit). */}
        <div
          ref={containerRef}
          className="youtube-app-player-host absolute inset-0 h-full w-full"
        />
        {/* Mouse shield: the IFrame API swaps the host div for a class-less iframe, so the
            CSS pointer-events rule misses it and hover shows YouTube's title / "More videos"
            / centre icon. Clicks land here and reach the area's play/pause handler. */}
        <div className="absolute inset-0 z-[4]" aria-hidden />

        {/* Paused: our own play badge (also covers YouTube's centre icon) */}
        {ready && !playing && errorCode == null && (
          <div className="pointer-events-none absolute inset-0 z-[5] flex items-center justify-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-black/75 text-white shadow-lg">
              <Play className="ml-1 h-7 w-7 fill-current" />
            </span>
          </div>
        )}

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
          onClick={() => {
            setPseudoFs(false);
            onClose();
          }}
          className="youtube-app-player-close absolute top-3 right-3 z-20 rounded-full bg-black/60 p-1.5 text-white hover:bg-black/80 transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Controls bar */}
      <div
        className="youtube-app-player-controls shrink-0 bg-zinc-900 px-2 py-1.5 sm:px-3 sm:py-2 flex flex-col gap-1"
        // Mouse only: a tap fires mouseenter with no mouseleave, which kept the bar up forever on phones.
        onPointerEnter={(e) => {
          if (e.pointerType === "mouse") overControlsRef.current = true;
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") overControlsRef.current = false;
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
        <div className="flex flex-wrap items-center gap-x-0.5 gap-y-1 sm:gap-x-1">
          {/* Rewind (hidden for live) */}
          {!isLive && (
            <button
              onClick={() => skip(-10)}
              disabled={!ready}
              className="yt-ctl-btn disabled:opacity-40 transition-colors"
              title="-10s"
            >
              <Rewind className="h-3.5 w-3.5" />
            </button>
          )}

          {/* Play / Pause */}
          <button
            onClick={togglePlay}
            disabled={!ready}
            className="yt-ctl-btn disabled:opacity-40 transition-colors"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>

          {/* Forward (hidden for live) */}
          {!isLive && (
            <button
              onClick={() => skip(10)}
              disabled={!ready}
              className="yt-ctl-btn disabled:opacity-40 transition-colors"
              title="+10s"
            >
              <FastForward className="h-3.5 w-3.5" />
            </button>
          )}

          {/* Volume */}
          <button
            onClick={toggleMute}
            className="yt-ctl-btn max-sm:!hidden transition-colors"
          >
            {muted || volume === 0 ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
          <input
            type="range"
            className="youtube-app-range youtube-app-range--volume hidden sm:block"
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
              className="inline-flex h-8 items-center gap-1 rounded-lg px-1.5 text-[10px] font-bold text-emerald-300"
            >
              <UserCheck className="h-4 w-4 sm:h-3 sm:w-3" />
              <span className="hidden sm:inline">Following</span>
            </span>
          )}

          {/* Add to my playlist */}
          {onAddToPlaylist && (
            <button
              onClick={onAddToPlaylist}
              title="Add to my playlist"
              className="yt-ctl-btn transition-colors"
            >
              <ListPlus className="h-3.5 w-3.5" />
            </button>
          )}

          {/* CC */}
          <button
            onClick={toggleCc}
            disabled={!ready}
            title="Subtitles"
            className={`yt-ctl-btn transition-colors disabled:opacity-40 ${
              ccEnabled ? "!bg-white !text-zinc-900" : ""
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
              className="yt-ctl-btn disabled:opacity-40 transition-colors"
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
            className="yt-ctl-btn transition-colors"
            title={fullscreen ? "Exit fullscreen" : "Fullscreen"}
          >
            {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
    </div>
  );
}
