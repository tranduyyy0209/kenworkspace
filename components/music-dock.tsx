"use client";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { toast } from "react-toastify";
import {
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Check,
  GripVertical,
  Heart,
  ListMusic,
  MicVocal,
  Plus,
  Repeat1,
  Search,
  Youtube,
  X,
  ChevronLeft,
  Loader2,
} from "lucide-react";
import {
  useMusicPlayer,
  type YTQueueItem,
} from "@/lib/yt-player-context";
import {
  YT_STATE_BUFFERING,
  YT_STATE_ENDED,
  YT_STATE_PLAYING,
  type YtPlayerApi,
} from "@/lib/youtube-watch";
import { MusicLyrics } from "@/components/music-lyrics";
import { createMusicPlayer } from "@/lib/music-yt-player";
import {
  addToMyPlaylist,
  createMyPlaylist,
  getMyPlaylists,
  getMyPlaylistItems,
  removeFromMyPlaylist,
  searchMusic,
  type MyPlaylist,
  type MyPlaylistItem,
} from "@/lib/youtube-storage";

// ─── Search + playlists popup ────────────────────────────────────────────────────

function formatDockTime(sec: number): string {
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  if (h > 0)
    return `${h}:${String(m % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

function toSong(v: YTQueueItem): YTQueueItem {
  return {
    videoId: v.videoId,
    title: v.title,
    thumbnail: v.thumbnail,
    channelTitle: v.channelTitle,
    publishedAt: v.publishedAt,
  };
}

/** "Sơn Tùng M-TP - Topic" / "EdSheeranVEVO" → the artist. */
function channelArtist(channel: string): string {
  return channel
    .replace(/\s*-\s*Topic$/i, "")
    .replace(/VEVO$/i, "")
    .replace(/\s+Official$/i, "")
    .trim();
}

const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const squash = (s: string) => plain(s).replace(/ /g, "");

/** Artist and song name out of a video title ("Bruno Mars - It Will Rain (Lyrics)"). */
function songParts(v: YTQueueItem): { artist: string; song: string } {
  const channel = channelArtist(v.channelTitle);
  const parts = v.title
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .split(/\s+[-–—|]\s+/)
    .map((x) => x.trim())
    .filter(Boolean);
  const own = parts.findIndex((x) => squash(x) === squash(channel));
  if (own >= 0) return { artist: channel, song: plain(parts[own === 0 ? 1 : 0] ?? "") };
  // Lyric channels and the like: titles are mostly "Artist - Song".
  if (parts.length > 1) return { artist: parts[0]!, song: plain(parts[1]!) };
  return { artist: channel, song: plain(parts[0] ?? v.title) };
}

const MAX_SUGGESTIONS = 8;

/** Other songs than the ones already in the queue: no second version of the same song. */
function pickSuggestions(found: YTQueueItem[], queue: YTQueueItem[]): YTQueueItem[] {
  const names = queue.map((v) => songParts(v).song).filter((n) => n.length > 2);
  const out: YTQueueItem[] = [];
  for (const v of found) {
    if (out.length >= MAX_SUGGESTIONS) break;
    const title = ` ${plain(v.title)} `;
    if (names.some((n) => title.includes(` ${n} `))) continue;
    out.push(toSong(v));
    const { song } = songParts(v);
    if (song.length > 2) names.push(song);
  }
  return out;
}

/** The heart button keeps songs in this one of "My Playlists". */
const LIKED_PLAYLIST = "Liked songs";

/** Songs liked with the heart button; `ids` is null until they are loaded. */
function useLikedSongs(enabled: boolean) {
  const [ids, setIds] = useState<Set<string> | null>(null);
  const playlistIdRef = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!enabled || ids) return;
    let alive = true;
    void (async () => {
      const pl = (await getMyPlaylists()).find((p) => p.name === LIKED_PLAYLIST);
      const items = pl ? await getMyPlaylistItems(pl.id) : [];
      if (!alive) return;
      playlistIdRef.current = pl?.id ?? null;
      setIds(new Set(items.map((v) => v.videoId)));
    })().catch(() => {
      /* offline: the button stays off */
    });
    return () => {
      alive = false;
    };
  }, [enabled, ids]);

  async function toggle(song: YTQueueItem) {
    if (!ids || busy) return;
    const liked = ids.has(song.videoId);
    const mark = (on: boolean) =>
      setIds((prev) => {
        const s = new Set(prev);
        if (on) s.add(song.videoId);
        else s.delete(song.videoId);
        return s;
      });
    setBusy(true);
    mark(!liked);
    try {
      if (liked) {
        if (playlistIdRef.current) await removeFromMyPlaylist(playlistIdRef.current, song.videoId);
      } else {
        playlistIdRef.current ??= (await createMyPlaylist(LIKED_PLAYLIST)).id;
        await addToMyPlaylist(playlistIdRef.current, toSong(song));
      }
    } catch (e) {
      // Saved from another tab already: that is what was asked for.
      if ((e as Error).message !== "Already in playlist") {
        mark(liked);
        toast.error("Could not save the song");
      }
    } finally {
      setBusy(false);
    }
  }

  return { ready: ids !== null, has: (id: string) => ids?.has(id) ?? false, toggle };
}

/** Last search, so reopening the popup shows it again. */
let lastSearch: { q: string; items: YTQueueItem[] } | null = null;

function MusicBrowser({
  focusSearch,
  hasCurrent,
  upcoming,
  onAdd,
  onRemove,
  onMove,
  onJump,
  onClose,
  onPlay,
}: {
  /** Off on phones: the keyboard would cover the list. */
  focusSearch: boolean;
  /** A song is on: pressing another one queues it (like karaoke) instead of cutting in. */
  hasCurrent: boolean;
  /** Songs after the current one. */
  upcoming: YTQueueItem[];
  onAdd: (item: YTQueueItem) => void;
  onRemove: (videoId: string) => void;
  onMove: (from: number, to: number) => void;
  /** Index in `upcoming`. */
  onJump: (i: number) => void;
  onClose: () => void;
  /** `list`: the playlist it is played from; none for a search result. */
  onPlay: (items: YTQueueItem[], idx: number, list?: string) => void;
}) {
  const [playlists, setPlaylists] = useState<MyPlaylist[]>([]);
  const [loading, setLoading] = useState(true);
  const [openPl, setOpenPl] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [items, setItems] = useState<MyPlaylistItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);
  const [tab, setTab] = useState<"queue" | "playlists">(upcoming.length > 0 ? "queue" : "playlists");
  const [query, setQuery] = useState(lastSearch?.q ?? "");
  const [results, setResults] = useState<YTQueueItem[] | null>(lastSearch?.items ?? null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const searchGenRef = useRef(0);

  // On Enter only: each YouTube search costs 1% of the free daily quota.
  async function runSearch() {
    const q = query.trim();
    if (!q) return;
    const gen = ++searchGenRef.current;
    setOpenPl(null);
    setSearching(true);
    setSearchError(null);
    try {
      const found = (await searchMusic(q)).map(toSong);
      if (gen !== searchGenRef.current) return;
      lastSearch = { q, items: found };
      setResults(found);
    } catch (e) {
      if (gen !== searchGenRef.current) return;
      setResults([]);
      setSearchError((e as Error).message || "Search failed");
    } finally {
      if (gen === searchGenRef.current) setSearching(false);
    }
  }

  function clearSearch() {
    searchGenRef.current++;
    lastSearch = null;
    setQuery("");
    setResults(null);
    setSearching(false);
    setSearchError(null);
  }

  const showingSearch = searching || results !== null;
  const songs: YTQueueItem[] = showingSearch ? (results ?? []) : items.map(toSong);
  const showingQueue = !showingSearch && !openPl && tab === "queue";
  const picked = new Set(upcoming.filter((v) => !v.auto).map((v) => v.videoId));

  useEffect(() => {
    let alive = true;
    getMyPlaylists()
      .then((pl) => {
        if (alive) setPlaylists(pl);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  function openPlaylist(pl: MyPlaylist) {
    setOpenPl(pl);
    setItems([]);
    setLoadingItems(true);
    getMyPlaylistItems(pl.id)
      .then((v) => setItems(v))
      .catch(() => {})
      .finally(() => setLoadingItems(false));
  }

  return (
    <div className="flex w-[min(18rem,calc(100vw-2rem-env(safe-area-inset-left)-env(safe-area-inset-right)))] max-h-[min(24rem,calc(100dvh-8rem))] flex-col rounded-2xl border border-zinc-200/90 bg-white/95 shadow-[0_8px_30px_-8px_rgba(0,0,0,0.18)] backdrop-blur-md dark:border-zinc-700/90 dark:bg-zinc-950/95 overflow-hidden">
      {/* Search */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch();
        }}
        className="flex shrink-0 items-center gap-2 border-b border-zinc-100 px-3 py-2.5 dark:border-zinc-800"
      >
        <button type="submit" aria-label="Search" className="shrink-0 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200">
          {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
        </button>
        <input
          autoFocus={focusSearch}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
          }}
          placeholder="Search music on YouTube"
          className="min-w-0 flex-1 bg-transparent text-base text-zinc-900 outline-none placeholder:text-zinc-400 sm:text-sm dark:text-zinc-100"
        />
        <button
          type="button"
          onClick={() => (query || showingSearch ? clearSearch() : onClose())}
          aria-label={query || showingSearch ? "Clear search" : "Close"}
          className="shrink-0 rounded-full p-1 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </form>

      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-zinc-100 dark:border-zinc-800 shrink-0">
        {openPl ? (
          <button
            onClick={() => {
              setOpenPl(null);
              setItems([]);
            }}
            className="rounded-full p-1 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
        ) : null}
        {openPl ? (
          <span className="flex-1 text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider truncate">
            {openPl.name}
          </span>
        ) : (
          (["queue", "playlists"] as const).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                clearSearch();
                setTab(id);
              }}
              className={`mr-2 text-xs font-semibold uppercase tracking-wider transition-colors ${
                tab === id && !showingSearch
                  ? "text-zinc-800 dark:text-zinc-100"
                  : "text-zinc-400 hover:text-zinc-600 dark:text-zinc-500 dark:hover:text-zinc-300"
              }`}
            >
              {id === "queue" ? (picked.size > 0 ? `Up next (${picked.size})` : "Up next") : "My Playlists"}
            </button>
          ))
        )}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto">
        {showingQueue ? (
          upcoming.length === 0 ? (
            <p className="px-4 py-6 text-center text-xs text-zinc-400">Nothing up next</p>
          ) : (
            <UpcomingList songs={upcoming} onJump={onJump} onRemove={onRemove} onMove={onMove} />
          )
        ) : !showingSearch && !openPl ? (
          loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />
            </div>
          ) : (
            <div className="py-1">
              {playlists.map((pl) => (
                <button
                  key={pl.id}
                  onClick={() => openPlaylist(pl)}
                  className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/60 transition-colors"
                >
                  <div className="h-8 w-8 shrink-0 rounded-lg bg-red-100 dark:bg-red-900/30 flex items-center justify-center">
                    <ListMusic className="h-4 w-4 text-red-500" />
                  </div>
                  <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200 truncate">
                    {pl.name}
                  </span>
                </button>
              ))}
              {playlists.length === 0 && (
                <p className="px-4 py-6 text-center text-xs text-zinc-400">
                  No playlists yet — add videos from the Videos page
                </p>
              )}
            </div>
          )
        ) : (showingSearch ? searching : loadingItems) ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />
          </div>
        ) : songs.length === 0 ? (
          <p className="px-4 py-6 text-center text-xs text-zinc-400">
            {searchError ?? (showingSearch ? "No results" : "No videos in this playlist")}
          </p>
        ) : (
          <div className="py-1">
            {songs.map((v, i) => (
              <SongRow
                key={`${v.videoId}-${i}`}
                song={v}
                onPlay={() => {
                  onPlay(songs, i, showingSearch ? undefined : openPl?.name);
                  onClose();
                }}
                pressQueues={hasCurrent}
                action={picked.has(v.videoId) ? "added" : "add"}
                onAction={() => (picked.has(v.videoId) ? onRemove(v.videoId) : onAdd(v))}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Heading of a song in "Up next". */
function sectionOf(v: YTQueueItem): string {
  if (!v.auto) return "Your picks";
  return v.list ?? "Suggested";
}

/** "Up next", reordered by dragging the handle (mouse or finger) or with ↑ / ↓ on it. */
function UpcomingList({
  songs,
  onJump,
  onRemove,
  onMove,
}: {
  songs: YTQueueItem[];
  onJump: (i: number) => void;
  onRemove: (videoId: string) => void;
  onMove: (from: number, to: number) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const onMoveRef = useRef(onMove);
  useEffect(() => {
    onMoveRef.current = onMove;
  });

  // Follows the song, not its place, so a row keeps its element while it moves.
  const seen = new Map<string, number>();
  const keys = songs.map((v) => {
    const n = seen.get(v.videoId) ?? 0;
    seen.set(v.videoId, n + 1);
    return `${v.videoId}:${n}`;
  });

  useEffect(() => {
    if (!dragKey) return;
    const move = (e: PointerEvent) => {
      const list = listRef.current;
      if (!list) return;
      const rows = [...list.querySelectorAll<HTMLElement>("[data-song]")];
      const from = rows.findIndex((r) => r.dataset.song === dragKey);
      if (from < 0) return;
      const to = rows.filter((r, i) => {
        const box = r.getBoundingClientRect();
        return i !== from && box.top + box.height / 2 < e.clientY;
      }).length;
      if (to !== from) onMoveRef.current(from, to);
      // Near the edge: bring the next rows into view.
      const scroller = list.parentElement;
      if (scroller) {
        const box = scroller.getBoundingClientRect();
        if (e.clientY < box.top + 28) scroller.scrollBy(0, -12);
        else if (e.clientY > box.bottom - 28) scroller.scrollBy(0, 12);
      }
    };
    const end = () => setDragKey(null);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
  }, [dragKey]);

  return (
    <div ref={listRef} className={`py-1 ${dragKey ? "select-none" : ""}`}>
      {songs.map((v, i) => {
        const key = keys[i]!;
        const section = sectionOf(v);
        return (
          <Fragment key={key}>
            {i === 0 || sectionOf(songs[i - 1]!) !== section ? (
              <p className="truncate px-3 pb-1 pt-2 text-[11px] font-semibold text-zinc-400 dark:text-zinc-500">
                {section}
              </p>
            ) : null}
            <div data-song={key} className={dragKey === key ? "bg-zinc-100 dark:bg-zinc-800" : ""}>
              <SongRow
                song={v}
                onPlay={() => onJump(i)}
                action="remove"
                onAction={() => onRemove(v.videoId)}
                handle={
                  <button
                    type="button"
                    title="Drag to reorder"
                    aria-label="Drag to reorder"
                    onPointerDown={(e) => {
                      if (e.button !== 0) return;
                      // Touch: the row may slide away from under the finger.
                      e.currentTarget.releasePointerCapture?.(e.pointerId);
                      setDragKey(key);
                    }}
                    onKeyDown={(e) => {
                      const to = e.key === "ArrowUp" ? i - 1 : e.key === "ArrowDown" ? i + 1 : -1;
                      if (to < 0 || to >= songs.length) return;
                      e.preventDefault();
                      e.stopPropagation();
                      onMove(i, to);
                    }}
                    className={`shrink-0 touch-none rounded-full p-1.5 text-zinc-400 transition-colors hover:bg-zinc-200/70 hover:text-zinc-700 dark:hover:bg-zinc-700 dark:hover:text-zinc-200 ${dragKey ? "cursor-grabbing" : "cursor-grab"}`}
                  >
                    <GripVertical className="h-4 w-4" />
                  </button>
                }
              />
            </div>
          </Fragment>
        );
      })}
    </div>
  );
}

function SongRow({
  song,
  onPlay,
  pressQueues = false,
  action,
  onAction,
  handle,
}: {
  song: YTQueueItem;
  onPlay: () => void;
  /** Pressing the row does the queue action; playing at once gets its own button. */
  pressQueues?: boolean;
  action: "add" | "added" | "remove";
  onAction: () => void;
  /** Drag handle, in the queue. */
  handle?: ReactNode;
}) {
  const label = action === "add" ? "Add to queue" : "Remove from queue";
  const Icon = action === "add" ? Plus : action === "added" ? Check : X;
  return (
    <div className="flex items-center pr-2 hover:bg-zinc-50 dark:hover:bg-zinc-800/60 transition-colors">
      <button
        type="button"
        onClick={pressQueues ? onAction : onPlay}
        title={pressQueues ? label : undefined}
        className="flex min-w-0 flex-1 items-center gap-2.5 py-2 pl-3 pr-1 text-left"
      >
        <div className="relative h-9 w-16 shrink-0 overflow-hidden rounded-lg bg-zinc-200 dark:bg-zinc-700">
          <Image src={song.thumbnail} alt="" fill sizes="64px" className="object-cover" unoptimized />
        </div>
        <div className="flex-1 min-w-0">
          <p title={song.title} className="text-xs font-medium text-zinc-800 dark:text-zinc-200 line-clamp-2 leading-snug">
            {song.title}
          </p>
          <p className="text-[10px] text-zinc-400 truncate">{song.channelTitle}</p>
        </div>
      </button>
      {handle}
      {pressQueues ? (
        <button
          type="button"
          onClick={onPlay}
          title="Play now"
          aria-label="Play now"
          className="shrink-0 rounded-full p-1.5 text-zinc-400 transition-colors hover:bg-zinc-200/70 hover:text-zinc-700 dark:hover:bg-zinc-700 dark:hover:text-zinc-200"
        >
          <Play className="h-4 w-4" />
        </button>
      ) : null}
      <button
        type="button"
        onClick={onAction}
        title={label}
        aria-label={label}
        className={`shrink-0 rounded-full p-1.5 transition-colors hover:bg-zinc-200/70 dark:hover:bg-zinc-700 ${
          action === "added" ? "text-emerald-600 dark:text-emerald-400" : "text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
        }`}
      >
        <Icon className="h-4 w-4" />
      </button>
    </div>
  );
}

// ─── Main dock ─────────────────────────────────────────────────────────────────

/** Floating music icon on every screen: search YouTube, play, keep playing between pages.
 *  Its player is its own; the video on /videos never goes in here. */
export function MusicDock() {
  const {
    current,
    queue,
    queueIdx,
    next,
    prev,
    play,
    playAt,
    enqueue,
    dequeue,
    moveUpcoming,
    appendAuto,
    playbackState,
    updatePlaybackState,
    activePlayerRef,
    close,
    restored,
  } = useMusicPlayer();
  /** Read when the player is built: a video brought back by a reload stays paused. */
  const liked = useLikedSongs(Boolean(current));
  const restoredRef = useRef(restored);
  restoredRef.current = restored;

  /** The player outlives renders: always call the newest version. */
  const onEndedRef = useRef<() => void>(() => {});

  const onBlockedRef = useRef<() => void>(() => {});

  const iframeHostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YtPlayerApi | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mountedRef = useRef(true);

  const currentIdRef = useRef(current?.videoId);
  const queueRef = useRef(queue);

  const [ready, setReady] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [coarsePointer, setCoarsePointer] = useState(false);
  const [showLibrary, setShowLibrary] = useState(false);
  const [showLyrics, setShowLyrics] = useState(false);
  /** The song on repeat. Another song on: the repeat is over. */
  const [loopId, setLoopId] = useState<string | null>(null);
  const seekingRef = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname() ?? "";
  const isRoomRoute = /^\/(watch|call)\/[^/]+/.test(pathname);

  // Track mounted state
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(pointer: coarse)");
    const sync = () => setCoarsePointer(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Close library / collapse panel when clicking outside
  useEffect(() => {
    if (!showLibrary && !expanded) return;
    function onDown(e: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setShowLibrary(false);
        setExpanded(false);
      }
    }
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [showLibrary, expanded]);

  // Fullscreen listener
  useEffect(() => {
    const onFs = () => {
      if (mountedRef.current)
        setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  // Build / rebuild the player for each song played. Keyed on the queue entry, not
  // the video id, so the same song twice in a row still plays twice.
  useEffect(() => {
    if (!current) {
      // Closed with X: the icon stays, so the player has to be stopped here.
      const old = playerRef.current;
      playerRef.current = null;
      if (old && activePlayerRef.current === old) activePlayerRef.current = null;
      try {
        old?.destroy();
      } catch {
        /* ignore */
      }
      setReady(false);
      return;
    }
    let cancelled = false;
    if (mountedRef.current) {
      setReady(false);
    }

    try {
      playerRef.current?.destroy();
    } catch {
      /* ignore */
    }
    playerRef.current = null;
    const host = iframeHostRef.current;
    if (!host) return;

    const gone = () => cancelled || !mountedRef.current;
    void createMusicPlayer(
      host,
      {
        videoId: current.videoId,
        autoplay: !restoredRef.current,
        onReady: (p) => {
          if (gone()) return;
          playerRef.current = p;
          const d = p.getDuration();
          const live = !isFinite(d) || d === 0;
          setReady(true);
          activePlayerRef.current = p;
          updatePlaybackState({ ready: true, isLive: live, duration: live ? 0 : d });
          if (!restoredRef.current) p.playVideo();
        },
        onStateChange: (state) => {
          if (gone()) return;
          updatePlaybackState({ playing: state === YT_STATE_PLAYING || state === YT_STATE_BUFFERING });
          if (state === YT_STATE_ENDED) onEndedRef.current();
        },
        onError: () => {
          if (gone()) return;
          updatePlaybackState({ playing: false });
          onBlockedRef.current();
        },
      },
      gone,
    ).then((p) => {
      if (!p) return;
      if (gone()) p.destroy();
      else playerRef.current = p;
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  // On the last song: suggest a few more by the same artist, so the music goes on.
  const refilledForRef = useRef<string | null>(null);
  const atLastSong = Boolean(current) && queueIdx >= queue.length - 1;
  useEffect(() => {
    if (!current || !atLastSong || !playbackState.playing) return;
    if (refilledForRef.current === current.videoId) return;
    refilledForRef.current = current.videoId;
    const q = songParts(current).artist || current.title;
    searchMusic(q)
      .then((found) => {
        // Closed or changed meanwhile: these belong to another queue.
        if (mountedRef.current && currentIdRef.current === current.videoId) {
          appendAuto(pickSuggestions(found, queueRef.current));
        }
      })
      .catch(() => {
        /* no more songs: the queue starts over instead */
      });
  }, [current, atLastSong, playbackState.playing, appendAuto]);

  // Poll current time and push to shared context
  useEffect(() => {
    tickRef.current = setInterval(() => {
      if (!mountedRef.current || seekingRef.current) return;
      const p = playerRef.current;
      if (!p) return;
      try {
        const t = p.getCurrentTime();
        const d = p.getDuration();
        if (isFinite(t)) updatePlaybackState({ currentTime: t });
        if (isFinite(d) && d > 0) updatePlaybackState({ duration: d });
      } catch {
        /* ignore */
      }
    }, 500);
    return () => {
      if (tickRef.current) clearInterval(tickRef.current);
      try {
        playerRef.current?.destroy();
      } catch {
        /* ignore */
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function togglePlay() {
    const p = activePlayerRef.current;
    if (!p) return;
    try {
      if (p.getPlayerState() === YT_STATE_PLAYING) p.pauseVideo();
      else p.playVideo();
    } catch {
      /* ignore */
    }
  }

  // Derived display values come from shared context — always in sync
  const { currentTime, duration, playing, isLive } = playbackState;
  const looping = Boolean(current) && loopId === current?.videoId;
  if (loopId && !looping) setLoopId(null);
  const invisible = isFullscreen;
  const panelExpanded = expanded;

  function primaryTransportClick() {
    if (!current) {
      setShowLibrary(true);
      return;
    }
    togglePlay();
  }

  function playFrom(items: YTQueueItem[], idx: number, list?: string) {
    const item = items[idx];
    if (!item) return;
    // Songs already picked by hand stay next in line.
    const picked = queue.slice(queueIdx + 1).filter((v) => !v.auto && v.videoId !== item.videoId);
    const song = { ...item, auto: false };
    if (!list) {
      // A search result: only this song. The other results are not a queue.
      const played = queue.slice(0, queueIdx + 1);
      play(song, [...played, song, ...picked], played.length);
      return;
    }
    const pickedIds = new Set(picked.map((v) => v.videoId));
    const rest = (songs: YTQueueItem[]) =>
      songs.filter((v) => !pickedIds.has(v.videoId)).map((v) => ({ ...v, auto: true, list }));
    const before = rest(items.slice(0, idx));
    play(song, [...before, song, ...picked, ...rest(items.slice(idx + 1))], before.length);
  }

  /** On repeat, or the only song in the queue: start it over. */
  function restartSong() {
    const p = playerRef.current;
    if (!p || !ready) return;
    try {
      p.seekTo(0, true);
      p.playVideo();
      updatePlaybackState({ ready: true, playing: true });
    } catch {
      /* ignore */
    }
  }

  function seekTo(sec: number) {
    try {
      activePlayerRef.current?.seekTo(sec, true);
      updatePlaybackState({ currentTime: sec });
    } catch {
      /* ignore */
    }
  }

  function addSong(item: YTQueueItem) {
    if (current) enqueue(item);
    else play(item);
  }

  useEffect(() => {
    currentIdRef.current = current?.videoId;
    queueRef.current = queue;
    onBlockedRef.current = () => {
      if (current) toast.error(`YouTube does not allow this one here: ${current.title}`);
      // Never swap a song picked by hand for a suggestion: go on only from a
      // suggestion, or to another picked song.
      const upNext = queue[queueIdx + 1];
      if (upNext && (current?.auto || !upNext.auto)) next();
    };
    onEndedRef.current = () => {
      if (looping) restartSong();
      else if (queueIdx < queue.length - 1) next();
      else if (queue.length > 1) playAt(0);
      else restartSong();
    };
  });

  function dismissDock() {
    refilledForRef.current = null;
    setExpanded(false);
    setShowLibrary(false);
    setShowLyrics(false);
    close();
  }

  /** Inside a watch / call room: no empty chip over the room's controls. */
  if (isRoomRoute && !current) {
    return null;
  }

  return (
    <div
      ref={rootRef}
      className={`group/dock fixed z-40 flex flex-col items-end gap-2 transition-opacity duration-200 bottom-[max(1.25rem,env(safe-area-inset-bottom,0px))] right-[max(1.25rem,env(safe-area-inset-right,0px))] ${invisible ? "opacity-0 pointer-events-none" : "opacity-100"}`}
    >
      {/* ── Library popup ── */}
      {showLibrary && (
        <MusicBrowser
          focusSearch={!coarsePointer}
          hasCurrent={Boolean(current)}
          upcoming={current ? queue.slice(queueIdx + 1) : []}
          onAdd={addSong}
          onRemove={dequeue}
          onMove={moveUpcoming}
          onJump={(i) => playAt(queueIdx + 1 + i)}
          onClose={() => setShowLibrary(false)}
          onPlay={playFrom}
        />
      )}

      {showLyrics && !showLibrary && current ? (
        <div onMouseEnter={() => setExpanded(true)} onMouseLeave={() => setExpanded(false)}>
          <MusicLyrics
            {...songParts(current)}
            duration={duration}
            currentTime={currentTime}
            onSeek={seekTo}
            onClose={() => {
              setShowLyrics(false);
              setExpanded(false);
            }}
          />
        </div>
      ) : null}

      {/* ── Controls row ── */}
      <div
        className="flex items-center justify-end"
        onMouseEnter={() => setExpanded(true)}
        onMouseLeave={() => setExpanded(false)}
      >
        {/* Expanded panel */}
        <div
          className={`overflow-hidden transition-all duration-200 ease-out ${
            panelExpanded
              ? "max-w-[min(404px,calc(100vw-2rem-env(safe-area-inset-left)-env(safe-area-inset-right)))] opacity-100 pr-2"
              : "max-w-0 opacity-0 pr-0 pointer-events-none"
          }`}
          style={{ minWidth: 0 }}
        >
          <div className="flex flex-col gap-1.5 rounded-2xl border border-zinc-200/90 bg-white/95 px-3 py-2.5 shadow-[0_8px_30px_-8px_rgba(0,0,0,0.18)] backdrop-blur-md ring-1 ring-zinc-900/[0.04] dark:border-zinc-700/90 dark:bg-zinc-950/95 dark:ring-white/[0.06]">
            {/* Top row: track info + controls + library */}
            <div className="flex items-center gap-2 max-sm:flex-wrap">
              {/* Track info */}
              <div className="w-32 min-w-0 shrink-0 max-sm:w-full">
                {current ? (
                  <>
                    <p
                      title={current.title}
                      className="truncate text-sm font-semibold leading-tight text-zinc-900 dark:text-zinc-50"
                    >
                      {current.title}
                    </p>
                    <p className="truncate text-xs leading-tight text-zinc-500 dark:text-zinc-400">
                      {isLive ? (
                        <span className="flex items-center gap-1 font-medium text-red-500">
                          <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" />
                          LIVE · {current.channelTitle}
                        </span>
                      ) : (
                        current.channelTitle
                      )}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="truncate text-sm font-semibold leading-tight text-zinc-900 dark:text-zinc-50">
                      YouTube
                    </p>
                    <p className="truncate text-xs leading-tight text-zinc-500 dark:text-zinc-400">
                      Playlists or{" "}
                      <Link
                        href="/videos"
                        className="font-medium text-red-600 underline-offset-2 hover:underline dark:text-red-400"
                      >
                        Videos
                      </Link>
                    </p>
                  </>
                )}
              </div>

              {/* Controls */}
              <div className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  onClick={prev}
                  disabled={!current || queueIdx <= 0}
                  className="rounded-full p-1.5 text-zinc-600 transition duration-200 hover:bg-zinc-100 disabled:opacity-30 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <SkipBack className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={primaryTransportClick}
                  disabled={Boolean(current) && !ready}
                  className="rounded-full bg-zinc-900 p-2 text-white shadow-sm transition duration-200 hover:scale-[1.06] hover:bg-zinc-800 disabled:opacity-40 disabled:hover:scale-100 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
                  title={!current ? "Choose music" : undefined}
                >
                  {current && playing ? (
                    <Pause className="h-[15px] w-[15px]" fill="currentColor" />
                  ) : (
                    <Play className="h-[15px] w-[15px]" fill="currentColor" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={next}
                  disabled={!current || queueIdx >= queue.length - 1}
                  className="rounded-full p-1.5 text-zinc-600 transition duration-200 hover:bg-zinc-100 disabled:opacity-30 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <SkipForward className="h-4 w-4" />
                </button>
              </div>

              {current ? (
                <button
                  type="button"
                  onClick={() => void liked.toggle(current)}
                  disabled={!liked.ready}
                  title={liked.has(current.videoId) ? "Remove from Liked songs" : "Save to Liked songs"}
                  aria-label={liked.has(current.videoId) ? "Remove from Liked songs" : "Save to Liked songs"}
                  className={`shrink-0 rounded-full p-1.5 transition duration-200 hover:bg-zinc-100 disabled:opacity-30 dark:hover:bg-zinc-800 ${liked.has(current.videoId) ? "text-red-500" : "text-zinc-400 dark:text-zinc-500"}`}
                >
                  <Heart className="h-4 w-4" fill={liked.has(current.videoId) ? "currentColor" : "none"} />
                </button>
              ) : null}

              {current && !isLive ? (
                <button
                  type="button"
                  onClick={() => setLoopId(looping ? null : current.videoId)}
                  aria-pressed={looping}
                  title={looping ? "Stop repeating" : "Repeat this song"}
                  aria-label="Repeat this song"
                  className={`shrink-0 rounded-full p-1.5 transition duration-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 ${looping ? "text-red-500" : "text-zinc-400 dark:text-zinc-500"}`}
                >
                  <Repeat1 className="h-4 w-4" />
                </button>
              ) : null}

              {current && !isLive ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowLibrary(false);
                    setShowLyrics(showLibrary || !showLyrics);
                  }}
                  aria-pressed={showLyrics && !showLibrary}
                  title="Lyrics"
                  aria-label="Lyrics"
                  className={`shrink-0 rounded-full p-1.5 transition duration-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 ${showLyrics && !showLibrary ? "text-red-500" : "text-zinc-400 dark:text-zinc-500"}`}
                >
                  <MicVocal className="h-4 w-4" />
                </button>
              ) : null}

              {/* Library button */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowLibrary((v) => !v);
                }}
                className={`shrink-0 rounded-full p-1.5 transition duration-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 ${showLibrary ? "text-red-500" : "text-zinc-400 dark:text-zinc-500"}`}
                title="Queue and playlists"
              >
                <ListMusic className="h-4 w-4" />
              </button>
            </div>

            {/* Seek bar — controls the active player */}
            {current && !isLive && duration > 0 && (
              <div className="flex items-center gap-2">
                <span className="w-8 shrink-0 text-right text-[10px] tabular-nums text-zinc-400">
                  {formatDockTime(currentTime)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={duration}
                  step={1}
                  value={Math.min(currentTime, duration)}
                  onChange={(e) => {
                    seekingRef.current = true;
                    // Optimistically update context so UI feels instant
                    updatePlaybackState({
                      currentTime: Number(e.target.value),
                    });
                  }}
                  onMouseUp={(e) => {
                    const t = Number((e.target as HTMLInputElement).value);
                    try {
                      activePlayerRef.current?.seekTo(t, true);
                    } catch {
                      /* ignore */
                    }
                    seekingRef.current = false;
                  }}
                  onTouchEnd={(e) => {
                    const t = Number((e.target as HTMLInputElement).value);
                    try {
                      activePlayerRef.current?.seekTo(t, true);
                    } catch {
                      /* ignore */
                    }
                    seekingRef.current = false;
                  }}
                  className="youtube-dock-range youtube-dock-range--seek"
                />
                <span className="w-8 shrink-0 text-[10px] tabular-nums text-zinc-400">
                  {formatDockTime(duration)}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Thumbnail (always visible) */}
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => {
              if (coarsePointer && !expanded) {
                setExpanded(true);
                return;
              }
              if (!current) setShowLibrary(true);
              else void togglePlay();
            }}
            disabled={Boolean(current) && !ready}
            aria-label={
              coarsePointer && !expanded
                ? "Expand player"
                : !current
                  ? "Choose music"
                  : playing
                    ? "Pause"
                    : "Play"
            }
            className="relative h-12 w-12 overflow-hidden rounded-2xl bg-zinc-200 shadow-md transition-all duration-200 hover:scale-105 hover:shadow-lg disabled:opacity-50 dark:bg-zinc-700"
          >
            {current?.thumbnail ? (
              <Image
                src={current.thumbnail}
                alt={current.title ?? ""}
                fill
                sizes="48px"
                className="object-cover"
                unoptimized
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-red-100 to-zinc-200 dark:from-zinc-800 dark:to-zinc-900">
                <Youtube className="h-6 w-6 text-red-400" />
              </div>
            )}
            {!playing && !panelExpanded ? (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/30">
                <Play
                  className="h-5 w-5 text-white drop-shadow-md"
                  fill="currentColor"
                />
              </div>
            ) : null}
            {playing && current ? (
              <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-red-500 shadow ring-[1.5px] ring-white dark:ring-zinc-900" />
            ) : null}
            {isLive ? (
              <span className="absolute bottom-0.5 left-0.5 rounded bg-red-600 px-1 text-[7px] font-bold text-white">
                LIVE
              </span>
            ) : null}
          </button>
          {/* Close the video (the icon stays); large tap target on touch devices */}
          {current ? <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              dismissDock();
            }}
            aria-label="Close player"
            className="absolute -right-2 -top-2 z-10 flex h-7 w-7 items-center justify-center rounded-full border border-white/20 bg-zinc-800 text-white shadow-md transition hover:bg-zinc-700 active:scale-95 dark:border-zinc-600 dark:bg-zinc-700 dark:hover:bg-zinc-600"
          >
            <X className="h-3.5 w-3.5" strokeWidth={2.5} />
          </button> : null}
        </div>
      </div>

      {/* Hidden iframe: the music player */}
      <div
        ref={iframeHostRef}
        className="absolute pointer-events-none"
        style={{
          width: 1,
          height: 1,
          overflow: "hidden",
          bottom: 0,
          right: 0,
          opacity: 0,
        }}
        aria-hidden
      />
    </div>
  );
}
