"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, RotateCcw, X } from "lucide-react";
import type { LyricLine } from "@/app/api/music-lyrics/route";

type Loaded = { key: string; lines: LyricLine[] | null };

/** Kept while the page is open: showing the words again does not ask again. */
const cache = new Map<string, LyricLine[]>();
/** After scrolling by hand, leave the list alone for a while. */
const HANDS_OFF_MS = 4000;
/** About five lines. */
const HEIGHT = "9.5rem";

/** Words of the song that is on; timed ones follow the music, and pressing a line jumps to it. */
export function MusicLyrics({
  artist,
  song,
  duration,
  currentTime,
  onSeek,
  onClose,
}: {
  artist: string;
  song: string;
  /** 0 until the player knows it. */
  duration: number;
  currentTime: number;
  onSeek: (sec: number) => void;
  onClose: () => void;
}) {
  const length = Math.round(duration);
  const key = `${artist}|${song}|${length}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [atTop, setAtTop] = useState(true);
  const listRef = useRef<HTMLDivElement | null>(null);
  const activeRef = useRef<HTMLButtonElement | null>(null);
  const touchedAtRef = useRef(0);

  const lines = cache.get(key) ?? (loaded?.key === key ? loaded.lines : undefined);

  useEffect(() => {
    if (length <= 0 || cache.has(key)) return;
    let alive = true;
    fetch(`/api/music-lyrics?${new URLSearchParams({ artist, song, duration: String(length) })}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as { lines: LyricLine[] };
        cache.set(key, data.lines);
        if (alive) setLoaded({ key, lines: data.lines });
      })
      .catch(() => {
        if (alive) setLoaded({ key, lines: null });
      });
    return () => {
      alive = false;
    };
  }, [key, artist, song, length, attempt]);

  // A little early: a line is read just before it is sung.
  const active = lines ? lines.findLastIndex((l) => l.t !== null && l.t <= currentTime + 0.3) : -1;

  useEffect(() => {
    const list = listRef.current;
    const el = activeRef.current;
    if (!list || !el || Date.now() - touchedAtRef.current < HANDS_OFF_MS) return;
    list.scrollTo({ top: el.offsetTop - list.clientHeight / 2 + el.clientHeight / 2, behavior: "smooth" });
  }, [active, lines]);

  const touched = () => {
    touchedAtRef.current = Date.now();
  };

  const note = "absolute inset-0 flex items-center justify-center";
  return (
    <div
      role="region"
      aria-label="Lyrics"
      className="relative overflow-hidden rounded-2xl border border-zinc-200/90 bg-white/95 shadow-[0_8px_30px_-8px_rgba(0,0,0,0.18)] ring-1 ring-zinc-900/[0.04] backdrop-blur-md dark:border-zinc-700/90 dark:bg-zinc-950/95 dark:ring-white/[0.06]"
      style={{ width: "min(21rem, calc(100vw - 2.5rem))", height: HEIGHT }}
    >
      <button
        type="button"
        onClick={onClose}
        title="Close lyrics"
        aria-label="Close lyrics"
        className="absolute right-1.5 top-1.5 z-10 rounded-full p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
      >
        <X className="h-3.5 w-3.5" aria-hidden />
      </button>
      {lines === undefined ? (
        <div className={note}>
          <Loader2 className="h-4 w-4 animate-spin text-zinc-400" aria-label="Loading" />
        </div>
      ) : lines === null ? (
        <div className={note}>
          <button
            type="button"
            onClick={() => {
              setLoaded(null);
              setAttempt((n) => n + 1);
            }}
            className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <RotateCcw className="h-3 w-3" aria-hidden />
            Try again
          </button>
        </div>
      ) : lines.length === 0 ? (
        <p className={`${note} text-xs text-zinc-400`}>No lyrics found</p>
      ) : (
        <div
          ref={listRef}
          onWheel={touched}
          onTouchMove={touched}
          onScroll={(e) => setAtTop(e.currentTarget.scrollTop < 8)}
          className="relative h-full overflow-y-auto overscroll-contain px-9 py-3 text-center [scrollbar-width:none]"
          style={{
            // Nothing above the first line: no fade there.
            maskImage: `linear-gradient(${atTop ? "#000" : "transparent"}, #000 28%, #000 72%, transparent)`,
          }}
        >
          {lines.map((l, i) =>
            l.t === null ? (
              <p key={i} className="min-h-3 py-0.5 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                {l.text}
              </p>
            ) : (
              <button
                key={i}
                ref={i === active ? activeRef : undefined}
                type="button"
                aria-current={i === active || undefined}
                onClick={() => {
                  touchedAtRef.current = 0;
                  onSeek(l.t!);
                }}
                className={`block w-full py-1 text-sm leading-snug transition-all duration-300 ${
                  i === active
                    ? "scale-105 font-semibold text-zinc-900 dark:text-white"
                    : "text-zinc-400 hover:text-zinc-600 dark:text-zinc-500 dark:hover:text-zinc-300"
                }`}
              >
                {l.text || "♪"}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
