"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { YtPlayerApi } from "./youtube-watch";

export type YTQueueItem = {
  videoId: string;
  title: string;
  thumbnail: string;
  channelTitle: string;
  publishedAt?: string;
};

type PlaybackState = {
  currentTime: number;
  duration: number;
  playing: boolean;
  isLive: boolean;
  ready: boolean;
};

const defaultPlayback: PlaybackState = {
  currentTime: 0,
  duration: 0,
  playing: false,
  isLive: false,
  ready: false,
};

/** Survives a reload of the same tab (sessionStorage), so the floating player comes
 *  back there; a new tab starts without it. */
export const YT_PLAYER_STORAGE_KEY = "ken_workspace_yt_player_v1";
/** User dismissed the floating dock (X) — hide until they play again from Videos. */
export const YT_DOCK_UI_HIDDEN_KEY = "ken_workspace_yt_dock_hidden_v1";

type YTPlayerCtx = {
  current: YTQueueItem | null;
  queue: YTQueueItem[];
  queueIdx: number;
  play: (video: YTQueueItem, queue?: YTQueueItem[], idx?: number) => void;
  playAt: (idx: number) => void;
  next: () => void;
  prev: () => void;
  close: () => void;
  /** True while an inline player on the page owns the audio — dock mutes itself. */
  muteAudio: boolean;
  setMuteAudio: (v: boolean) => void;
  /** Single source of truth for playback — updated by whoever currently owns the player. */
  playbackState: PlaybackState;
  updatePlaybackState: (patch: Partial<PlaybackState>) => void;
  /**
   * Always-current currentTime ref — safe to read in effect cleanups / closures
   * without stale-closure issues (does NOT trigger re-renders).
   */
  latestCurrentTimeRef: React.MutableRefObject<number>;
  /** Points to the currently active YT.Player instance (dock or inline player). */
  activePlayerRef: React.MutableRefObject<YtPlayerApi | null>;
  /** True when the inline YouTubePlayer component is mounted and owns the player. */
  mainPlayerActive: boolean;
  setMainPlayerActive: (v: boolean) => void;
  /** The current video came back from a reload, not from a press of play: show it
   *  paused, never start it by itself. */
  restored: boolean;
};

/** Everything but the playback position: changes only on play/queue/close. */
const Ctx = createContext<Omit<YTPlayerCtx, "playbackState"> | null>(null);
/** Playback position, updated 4 times a second while a video plays. Kept apart so
 *  pages that only start videos (e.g. /videos with its long lists) do not
 *  re-render with it; that made video pages lag on phones. */
const PlaybackCtx = createContext<PlaybackState>(defaultPlayback);

export function YTPlayerProvider({ children }: { children: React.ReactNode }) {
  const [current, setCurrent] = useState<YTQueueItem | null>(null);
  const [queue, setQueue] = useState<YTQueueItem[]>([]);
  const [queueIdx, setQueueIdx] = useState(0);
  const [muteAudio, setMuteAudio] = useState(false);
  const [playbackState, setPlaybackState] = useState<PlaybackState>(defaultPlayback);
  const latestCurrentTimeRef = useRef(0);
  const activePlayerRef = useRef<YtPlayerApi | null>(null);
  const [mainPlayerActive, setMainPlayerActive] = useState(false);
  const [restored, setRestored] = useState(false);
  const hydratedRef = useRef(false);

  useEffect(() => {
    if (hydratedRef.current || typeof window === "undefined") return;
    hydratedRef.current = true;
    try {
      // Older builds kept the player in localStorage, so every new tab brought it
      // back playing: drop that copy.
      localStorage.removeItem(YT_PLAYER_STORAGE_KEY);
      const raw = sessionStorage.getItem(YT_PLAYER_STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw) as {
        queue?: YTQueueItem[];
        queueIdx?: number;
        current?: YTQueueItem | null;
      };
      const q = Array.isArray(data.queue) ? data.queue : [];
      const idx = Math.max(
        0,
        Math.min(
          typeof data.queueIdx === "number" ? data.queueIdx : 0,
          Math.max(0, q.length - 1),
        ),
      );
      const chosen =
        (q[idx] && typeof q[idx]!.videoId === "string" ? q[idx] : null) ??
        (data.current &&
        typeof data.current.videoId === "string" &&
        data.current.videoId.length > 0
          ? data.current
          : null);
      if (!chosen?.videoId) return;
      const safeQueue =
        q.length > 0
          ? q.filter((x) => x && typeof x.videoId === "string")
          : [chosen];
      const safeIdx = Math.min(
        Math.max(0, idx),
        Math.max(0, safeQueue.length - 1),
      );
      setQueue(safeQueue);
      setQueueIdx(safeIdx);
      setCurrent(safeQueue[safeIdx] ?? chosen);
      setRestored(true);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if (!current?.videoId || queue.length === 0) return;
      sessionStorage.setItem(
        YT_PLAYER_STORAGE_KEY,
        JSON.stringify({
          v: 1,
          current,
          queue,
          queueIdx,
        }),
      );
    } catch {
      /* ignore */
    }
  }, [current, queue, queueIdx]);

  const updatePlaybackState = useCallback((patch: Partial<PlaybackState>) => {
    if (patch.currentTime !== undefined) latestCurrentTimeRef.current = patch.currentTime;
    setPlaybackState((prev) => {
      // Nothing new (e.g. the same duration every tick): keep the state, no re-render.
      const keys = Object.keys(patch) as (keyof PlaybackState)[];
      if (keys.every((k) => prev[k] === patch[k])) return prev;
      return { ...prev, ...patch };
    });
  }, []);

  const play = useCallback((video: YTQueueItem, q?: YTQueueItem[], idx?: number) => {
    const newQueue = q ?? [video];
    const newIdx = idx ?? 0;
    setQueue(newQueue);
    setQueueIdx(newIdx);
    setCurrent(newQueue[newIdx] ?? video);
    setRestored(false);
    // Reset playback state for the new video
    setPlaybackState(defaultPlayback);
    latestCurrentTimeRef.current = 0;
    try {
      if (typeof window !== "undefined") {
        localStorage.removeItem(YT_DOCK_UI_HIDDEN_KEY);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const next = useCallback(() => {
    setQueueIdx((i) => {
      const nextIdx = i + 1 < queue.length ? i + 1 : i;
      if (nextIdx !== i) {
        setCurrent(queue[nextIdx] ?? null);
        setRestored(false);
        setPlaybackState(defaultPlayback);
        latestCurrentTimeRef.current = 0;
      }
      return nextIdx;
    });
  }, [queue]);

  const prev = useCallback(() => {
    setQueueIdx((i) => {
      const prevIdx = i - 1 >= 0 ? i - 1 : 0;
      if (prevIdx !== i) {
        setCurrent(queue[prevIdx] ?? null);
        setRestored(false);
        setPlaybackState(defaultPlayback);
        latestCurrentTimeRef.current = 0;
      }
      return prevIdx;
    });
  }, [queue]);

  const playAt = useCallback((idx: number) => {
    const item = queue[idx];
    if (!item) return;
    setQueueIdx(idx);
    setCurrent(item);
    setRestored(false);
    setPlaybackState(defaultPlayback);
    latestCurrentTimeRef.current = 0;
  }, [queue]);

  const close = useCallback(() => {
    setCurrent(null);
    setQueue([]);
    setQueueIdx(0);
    setPlaybackState(defaultPlayback);
    latestCurrentTimeRef.current = 0;
    try {
      if (typeof window !== "undefined") {
        sessionStorage.removeItem(YT_PLAYER_STORAGE_KEY);
        localStorage.setItem(YT_DOCK_UI_HIDDEN_KEY, "1");
      }
    } catch {
      /* ignore */
    }
  }, []);

  const value = useMemo(() => ({
    current, queue, queueIdx, play, playAt, next, prev, close,
    muteAudio, setMuteAudio,
    updatePlaybackState, latestCurrentTimeRef,
    activePlayerRef,
    mainPlayerActive, setMainPlayerActive,
    restored,
  }), [current, queue, queueIdx, play, playAt, next, prev, close, muteAudio, updatePlaybackState, mainPlayerActive, restored]);

  return (
    <Ctx.Provider value={value}>
      <PlaybackCtx.Provider value={playbackState}>{children}</PlaybackCtx.Provider>
    </Ctx.Provider>
  );
}

/** The player context with the playback position (re-renders 4×/s while playing). */
export function useYTPlayer(): YTPlayerCtx {
  const ctx = useContext(Ctx);
  const playbackState = useContext(PlaybackCtx);
  if (!ctx) throw new Error("useYTPlayer must be used within YTPlayerProvider");
  return useMemo(() => ({ ...ctx, playbackState }), [ctx, playbackState]);
}

/** Queue and controls only, without the playback position: no re-render while a video plays. */
export function useYTPlayerControls(): Omit<YTPlayerCtx, "playbackState"> {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useYTPlayerControls must be used within YTPlayerProvider");
  return ctx;
}

/** {@link useYTPlayerControls} outside a provider too (null there). */
export function useYTPlayerControlsOptional(): Omit<YTPlayerCtx, "playbackState"> | null {
  return useContext(Ctx);
}
