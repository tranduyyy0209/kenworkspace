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
  /** Put in the queue by the app, not picked by hand: picked songs go before these. */
  auto?: boolean;
  /** Name of the playlist it came with. */
  list?: string;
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

/** Survive a reload of the same tab (sessionStorage). A new tab starts without the video,
 *  but with the last music queue (also in localStorage), paused.
 *  Two separate players: the video on /videos, and the music icon on every screen. */
const VIDEO_STORAGE_KEY = "ken_workspace_yt_player_v1";
const MUSIC_STORAGE_KEY = "ken_workspace_music_player_v2";

type YTPlayerCtx = {
  current: YTQueueItem | null;
  queue: YTQueueItem[];
  queueIdx: number;
  play: (video: YTQueueItem, queue?: YTQueueItem[], idx?: number) => void;
  playAt: (idx: number) => void;
  /** Play after the current one, behind songs already picked by hand. */
  enqueue: (item: YTQueueItem) => void;
  /** Take an upcoming song out of the queue. */
  dequeue: (videoId: string) => void;
  /** Reorder the upcoming songs; indexes count from the song after the current one.
   *  The song joins the group it lands in; the top spot is always a pick. */
  moveUpcoming: (from: number, to: number) => void;
  /** Add songs at the end; the ones already in the queue are skipped. */
  appendAuto: (items: YTQueueItem[]) => void;
  next: () => void;
  prev: () => void;
  close: () => void;
  /** Single source of truth for playback — updated by whoever currently owns the player. */
  playbackState: PlaybackState;
  updatePlaybackState: (patch: Partial<PlaybackState>) => void;
  /**
   * Always-current currentTime ref — safe to read in effect cleanups / closures
   * without stale-closure issues (does NOT trigger re-renders).
   */
  latestCurrentTimeRef: React.MutableRefObject<number>;
  /** The YT.Player instance now playing this queue. */
  activePlayerRef: React.MutableRefObject<YtPlayerApi | null>;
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
const MusicCtx = createContext<Omit<YTPlayerCtx, "playbackState"> | null>(null);
const MusicPlaybackCtx = createContext<PlaybackState>(defaultPlayback);

/** One player: its queue, its position, and its copy in sessionStorage. */
function PlayerProvider({
  storageKey,
  keepForNewTabs = false,
  controls: Controls,
  playback: Playback,
  children,
}: {
  storageKey: string;
  /** Also keep the queue for the next tab, after this one is closed. */
  keepForNewTabs?: boolean;
  controls: typeof Ctx;
  playback: typeof PlaybackCtx;
  children: React.ReactNode;
}) {
  const [current, setCurrent] = useState<YTQueueItem | null>(null);
  const [queue, setQueue] = useState<YTQueueItem[]>([]);
  const [queueIdx, setQueueIdx] = useState(0);
  const [playbackState, setPlaybackState] = useState<PlaybackState>(defaultPlayback);
  const latestCurrentTimeRef = useRef(0);
  const activePlayerRef = useRef<YtPlayerApi | null>(null);
  const [restored, setRestored] = useState(false);
  const hydratedRef = useRef(false);

  useEffect(() => {
    if (hydratedRef.current || typeof window === "undefined") return;
    hydratedRef.current = true;
    try {
      // Older builds kept the player in localStorage, so every new tab brought it
      // back playing: drop that copy.
      if (!keepForNewTabs) localStorage.removeItem(storageKey);
      const raw =
        sessionStorage.getItem(storageKey) ??
        (keepForNewTabs ? localStorage.getItem(storageKey) : null);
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
  }, [storageKey, keepForNewTabs]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if (!current?.videoId || queue.length === 0) return;
      const saved = JSON.stringify({ v: 1, current, queue, queueIdx });
      sessionStorage.setItem(storageKey, saved);
      // A tab that only shows the old queue must not overwrite the one in use.
      if (keepForNewTabs && !restored) localStorage.setItem(storageKey, saved);
    } catch {
      /* ignore */
    }
  }, [storageKey, keepForNewTabs, restored, current, queue, queueIdx]);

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

  const enqueue = useCallback((item: YTQueueItem) => {
    setQueue((q) => {
      const rest = q.filter((x, i) => i <= queueIdx || x.videoId !== item.videoId);
      const firstAuto = rest.findIndex((x, i) => i > queueIdx && x.auto);
      const at = firstAuto < 0 ? rest.length : firstAuto;
      return [...rest.slice(0, at), { ...item, auto: false, list: undefined }, ...rest.slice(at)];
    });
  }, [queueIdx]);

  const dequeue = useCallback((videoId: string) => {
    setQueue((q) => q.filter((x, i) => i <= queueIdx || x.videoId !== videoId));
  }, [queueIdx]);

  const moveUpcoming = useCallback((from: number, to: number) => {
    setQueue((q) => {
      const rest = q.slice(queueIdx + 1);
      const [item] = rest.splice(from, 1);
      if (!item) return q;
      const above = to > 0 ? rest[to - 1] : undefined;
      rest.splice(to, 0, { ...item, auto: above?.auto ?? false, list: above?.list });
      return [...q.slice(0, queueIdx + 1), ...rest];
    });
  }, [queueIdx]);

  const appendAuto = useCallback((items: YTQueueItem[]) => {
    setQueue((q) => {
      const have = new Set(q.map((x) => x.videoId));
      const fresh = items.filter((x) => !have.has(x.videoId));
      return fresh.length ? [...q, ...fresh.map((x) => ({ ...x, auto: true }))] : q;
    });
  }, []);

  const close = useCallback(() => {
    setCurrent(null);
    setQueue([]);
    setQueueIdx(0);
    setPlaybackState(defaultPlayback);
    latestCurrentTimeRef.current = 0;
    try {
      if (typeof window !== "undefined") {
        sessionStorage.removeItem(storageKey);
        if (keepForNewTabs) localStorage.removeItem(storageKey);
      }
    } catch {
      /* ignore */
    }
  }, [storageKey, keepForNewTabs]);

  const value = useMemo(() => ({
    current, queue, queueIdx, play, playAt, enqueue, dequeue, moveUpcoming, appendAuto, next, prev, close,
    updatePlaybackState, latestCurrentTimeRef,
    activePlayerRef,
    restored,
  }), [current, queue, queueIdx, play, playAt, enqueue, dequeue, moveUpcoming, appendAuto, next, prev, close, updatePlaybackState, restored]);

  return (
    <Controls.Provider value={value}>
      <Playback.Provider value={playbackState}>{children}</Playback.Provider>
    </Controls.Provider>
  );
}

function pausePlayer(p: YtPlayerApi | null) {
  try {
    p?.pauseVideo();
  } catch {
    /* ignore */
  }
}

/** Never both at once: starting the video pauses the music, and the other way round. */
function OnePlayerAtATime() {
  const video = useContext(Ctx);
  const music = useContext(MusicCtx);
  const videoPlaying = useContext(PlaybackCtx).playing;
  const musicPlaying = useContext(MusicPlaybackCtx).playing;
  const videoRef = video?.activePlayerRef;
  const musicRef = music?.activePlayerRef;
  useEffect(() => {
    if (videoPlaying) pausePlayer(musicRef?.current ?? null);
  }, [videoPlaying, musicRef]);
  useEffect(() => {
    if (musicPlaying) pausePlayer(videoRef?.current ?? null);
  }, [musicPlaying, videoRef]);

  // The same queue can be open in two tabs: music started in one pauses the other.
  const channelRef = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel("ken_workspace_music");
    channel.onmessage = () => pausePlayer(musicRef?.current ?? null);
    channelRef.current = channel;
    return () => {
      channelRef.current = null;
      channel.close();
    };
  }, [musicRef]);
  useEffect(() => {
    if (musicPlaying) channelRef.current?.postMessage("playing");
  }, [musicPlaying]);
  return null;
}

export function YTPlayerProvider({ children }: { children: React.ReactNode }) {
  return (
    <PlayerProvider storageKey={VIDEO_STORAGE_KEY} controls={Ctx} playback={PlaybackCtx}>
      <PlayerProvider storageKey={MUSIC_STORAGE_KEY} keepForNewTabs controls={MusicCtx} playback={MusicPlaybackCtx}>
        <OnePlayerAtATime />
        {children}
      </PlayerProvider>
    </PlayerProvider>
  );
}

/** The music icon's own player, separate from the video on /videos. */
export function useMusicPlayer(): YTPlayerCtx {
  const ctx = useContext(MusicCtx);
  const playbackState = useContext(MusicPlaybackCtx);
  if (!ctx) throw new Error("useMusicPlayer must be used within YTPlayerProvider");
  return useMemo(() => ({ ...ctx, playbackState }), [ctx, playbackState]);
}

/** The music icon's controls without its position: no re-render while a song plays. */
export function useMusicPlayerControls(): Omit<YTPlayerCtx, "playbackState"> {
  const ctx = useContext(MusicCtx);
  if (!ctx) throw new Error("useMusicPlayerControls must be used within YTPlayerProvider");
  return ctx;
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
