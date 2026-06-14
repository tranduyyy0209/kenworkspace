"use client";

import {
  LIBRARY_PAGE_SIZE,
  LEVEL_COLORS,
  LEVEL_LABELS,
  type LibraryPuzzleNav,
  type PuzzleSort,
  normalizeSort,
  playSound,
  puzzleTagAccentClasses,
  readPuzzleLibraryNav,
  writePuzzleLibraryNav,
  PuzzleMiniBoard,
} from "./chess-workspace-shared";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Chess } from "chess.js";
import { toast } from "react-toastify";
import {
  ArrowLeft, BookOpen, Calendar, Check, ChevronDown, ChevronLeft, ChevronRight, Copy,
  Crown, Filter, Flag, Lightbulb, Loader2, MessageSquare, Mic, MicOff, Microscope, Play,
  RefreshCw, Send, Star, Swords, Trophy, Undo2, Users,
  Volume2, VolumeX, X, Zap,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { authFetch, useAuth } from "@/lib/auth-context";
import { broadcastDailyCounterUpdate } from "@/lib/daily-task-counter-broadcast";
import {
  CHESS_PUZZLES_DAILY_COUNTER_KEY,
  CHESS_PUZZLES_DAILY_TASK_KEY,
} from "@/lib/chess/chess-puzzle-daily-constants";
import {
  HINT_MAX_LEVEL,
  buildLevel1Hint,
  buildLevel2Hint,
  buildLevel3Hint,
  type PuzzleHint,
} from "@/lib/puzzleHints";
import { supabase } from "@/lib/supabase";
import { createChessGame, getChessGame, joinChessGame, updateChessGame, type ChessGame } from "@/lib/chess-storage";
import { useMeetCall } from "@/lib/meet-call-context";
import { type BuiltInPuzzle } from "@/lib/chess-puzzles-data";
function ChessSectionSkeleton({ label }: { label: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-zinc-400">
      <Loader2 className="h-8 w-8 animate-spin" />
      <p className="text-sm">{label}</p>
    </div>
  );
}

const GameReview = dynamic(() => import("./game-review").then((m) => m.GameReview), {
  ssr: false,
  loading: () => <ChessSectionSkeleton label="Loading game review…" />,
});
const OpeningTrainer = dynamic(() => import("./opening-trainer").then((m) => m.OpeningTrainer), {
  ssr: false,
  loading: () => <ChessSectionSkeleton label="Loading opening trainer…" />,
});
const EndgameTrainer = dynamic(() => import("./endgame-trainer").then((m) => m.EndgameTrainer), {
  ssr: false,
  loading: () => <ChessSectionSkeleton label="Loading endgame trainer…" />,
});
const PuzzleRush = dynamic(() => import("./puzzle-rush").then((m) => m.PuzzleRush), {
  ssr: false,
  loading: () => <ChessSectionSkeleton label="Loading Puzzle Rush…" />,
});
import { ChessMoveAnnounceChip } from "@/components/chess-move-announce-chip";
import { useChessMoveAnnouncement } from "@/hooks/use-chess-move-announcement";
import { useCoarsePointer } from "@/hooks/use-coarse-pointer";
import type { Move } from "chess.js";
import type { Arrow as ChessboardArrow } from "react-chessboard";
import { defaultArrowOptions } from "react-chessboard";
import { ChessBoardWrapper, computeChessBoardSize, useChessBoardSize } from "@/components/chess/ChessBoardWrapper";
import { BoardLayoutShell } from "@/components/chess/board-layout-shell";
import {
  FeedbackPanel,
  SidebarTitle,
  SidebarState,
  SidebarStatGrid,
  SidebarStat,
  SidebarDominant,
  SidebarButton,
} from "@/components/chess/board-workspace";
import { GamePuzzleCoachChat } from "@/components/chess/GamePuzzleCoachChat";
import { ChessMoveHistoryPanel, historyFromPgn } from "@/components/chess/chess-move-history-panel";
import { squareStylesForLastMove } from "@/components/chess/move-highlight-styles";
import { useChessLegalMoves } from "@/hooks/use-chess-legal-moves";

const PUZZLE_ARROW_USER = "rgba(34, 197, 94, 0.95)";
const PUZZLE_ARROW_OPPONENT = "rgba(100, 116, 139, 0.9)";
const PUZZLE_ARROW_WRONG = "rgba(239, 68, 68, 0.95)";

// ─── Types ────────────────────────────────────────────────────────────────────

import type { LibraryPuzzle, PuzzleLevel } from "@/lib/chess-types";
import type { GamePuzzleAsLibrary } from "@/lib/chess/puzzles-api/game-puzzles-repo";
import {
  buildGamePuzzleLesson,
  uciToSan,
} from "@/lib/chess/game-puzzle-lesson";
import type { GamePuzzleNav } from "@/lib/chess/game-puzzle-nav";
import {
  CHESS_PUZZLE_PROGRESS_EVENT,
  clearGamePuzzleNav,
  GAME_PUZZLES_PAGE_SIZE,
  readGamePuzzleNav,
  writeGamePuzzleNav,
} from "@/lib/chess/game-puzzle-nav";
export type { LibraryPuzzle };


// ─── Puzzle Library ───────────────────────────────────────────────────────────

/** Theme + opening catalogue fetched from /api/chess/themes & /api/chess/openings.
 *  Cached at module scope so the second time the user opens the library page
 *  (or remounts the component) we don't re-hit the network. */
type ThemeMeta = { key: string; name: string; description: string; count: number };
type ThemeGroupMeta = { id: string; name: string; themes: ThemeMeta[] };
type OpeningMeta = {
  family: string;
  key: string;
  color: "white" | "black";
  count: number;
  variations: { key: string; name: string; count: number }[];
};
// Per-level caches — counts on each chip should reflect the *active*
// difficulty (Lichess does the same; "Fork (246K)" beginner ≠ 1.2M overall).
// Cache by level so flipping back and forth doesn't re-hit the network.
const _themesByLevel = new Map<string, Promise<ThemeGroupMeta[]>>();
const _openingsByLevel = new Map<string, Promise<OpeningMeta[]>>();

function fetchThemesMeta(level: PuzzleLevel): Promise<ThemeGroupMeta[]> {
  let p = _themesByLevel.get(level);
  if (!p) {
    p = fetch(`/api/chess/themes?level=${encodeURIComponent(level)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("themes fetch failed"))))
      .then((j) => (j.groups ?? []) as ThemeGroupMeta[])
      .catch((e) => {
        _themesByLevel.delete(level); // allow retry
        throw e;
      });
    _themesByLevel.set(level, p);
  }
  return p;
}
function fetchOpeningsMeta(level: PuzzleLevel): Promise<OpeningMeta[]> {
  let p = _openingsByLevel.get(level);
  if (!p) {
    p = fetch(`/api/chess/openings?level=${encodeURIComponent(level)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("openings fetch failed"))))
      .then((j) => (j.openings ?? []) as OpeningMeta[])
      .catch((e) => {
        _openingsByLevel.delete(level);
        throw e;
      });
    _openingsByLevel.set(level, p);
  }
  return p;
}

function puzzleVisiblePages(current: number, total: number): (number | "gap")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const set = new Set<number>();
  set.add(1);
  set.add(total);
  for (let i = current - 1; i <= current + 1; i++) {
    if (i >= 1 && i <= total) set.add(i);
  }
  const sorted = [...set].sort((a, b) => a - b);
  const out: (number | "gap")[] = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i]! - sorted[i - 1]! > 1) out.push("gap");
    out.push(sorted[i]!);
  }
  return out;
}

/** Above which `totalPages` we drop the numbered jump-to control and show
 *  only Prev / Random / Next. 50 pages is the threshold because:
 *    - cap = 1000 (capped multi-theme totals) → exactly 50 pages, treated
 *      as "compact" mode anyway because the count is fuzzy.
 *    - 50 numbered buttons fit on a row at desktop; 84 K do not. */
const PAGINATION_NUMBERED_LIMIT = 50;

/** Sticky-header pagination control — always visible without scrolling
 *  past the grid. Adapts to result-set size:
 *    small (≤ 50 pages, exact): Prev / [1 2 … N] / Next
 *    large (> 50 pages, or capped): Prev / Random / Next + "Showing 1–20 of …"
 *  The Random button matters more than numbered jumps for the personal-
 *  training use-case ("give me a different puzzle"). */
function PaginationStrip({
  rangeStart,
  rangeEnd,
  total,
  totalIsCapped,
  safePage,
  totalPages,
  loading,
  onPrev,
  onNext,
  onRandom,
  onJump,
  puzzlesOnPage,
  pageSize,
}: {
  rangeStart: number;
  rangeEnd: number;
  total: number;
  totalIsCapped: boolean;
  safePage: number;
  totalPages: number;
  loading: boolean;
  onPrev: () => void;
  onNext: () => void;
  onRandom: () => void;
  /** Used only in the small-result numbered branch; ignored when compact. */
  onJump: (page: number) => void;
  puzzlesOnPage: number;
  pageSize: number;
}) {
  if (total === 0) return null;
  const compact = totalIsCapped || totalPages > PAGINATION_NUMBERED_LIMIT;
  const visiblePages = puzzleVisiblePages(safePage, totalPages);
  const formattedTotal = totalIsCapped
    ? `${total.toLocaleString()}+`
    : total.toLocaleString();
  // For capped totals: enable Next while the last response was a full page
  // (more pages probably exist beyond the cap).
  const nextDisabled = loading
    ? true
    : totalIsCapped
      ? puzzlesOnPage < pageSize
      : safePage >= totalPages;
  const btn =
    "inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800";
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1.5">
      <span className="hidden truncate text-[11px] text-zinc-500 dark:text-zinc-400 sm:block">
        {rangeStart.toLocaleString()}–{rangeEnd.toLocaleString()} of {formattedTotal}
      </span>
      <button type="button" disabled={safePage <= 1 || loading} onClick={onPrev} className={btn} aria-label="Previous page">
        <ChevronLeft className="h-4 w-4" />
        <span className="hidden sm:inline">Prev</span>
      </button>
      {compact ? (
        <button
          type="button"
          onClick={onRandom}
          disabled={loading || totalPages <= 1}
          className={`${btn} bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/30 dark:hover:bg-emerald-900/40`}
          title="Jump to a random page"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Random
        </button>
      ) : (
        <div className="hidden min-w-0 items-center gap-0.5 md:flex">
          {visiblePages.map((item, idx) =>
            item === "gap" ? (
              <span key={`g-${idx}`} className="px-1 text-zinc-400">…</span>
            ) : (
              <button
                key={item}
                type="button"
                disabled={loading}
                onClick={() => onJump(item)}
                className={`min-w-[2rem] rounded-lg px-1.5 py-1 text-xs font-medium transition ${
                  item === safePage
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                    : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                }`}
              >
                {item.toLocaleString()}
              </button>
            ),
          )}
        </div>
      )}
      <button type="button" disabled={nextDisabled} onClick={onNext} className={btn} aria-label="Next page">
        <span className="hidden sm:inline">Next</span>
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}

type PuzzleProgressFilter = "all" | "unsolved" | "solved";

export function PuzzleLibrary({ onBack, onSolve }: { onBack: () => void; onSolve: (p: LibraryPuzzle, nav: LibraryPuzzleNav) => void }) {
  const { user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const levels: PuzzleLevel[]  = ["beginner", "intermediate", "hard", "expert"];

  // ── URL state initialisation ─────────────────────────────────────────────
  // Read filter state from URL on first mount so deep-links work
  // (`/chess/puzzles?level=expert&themes=fork,middlegame`). After mount this
  // becomes one-way — state changes write to the URL, URL changes don't
  // pull back into state. Two-way binding adds feedback risk; for a personal
  // app the deep-link in / state out direction is what matters.
  const initialLevel = (() => {
    const raw = searchParams?.get("level");
    return raw && (levels as readonly string[]).includes(raw) ? (raw as PuzzleLevel) : "beginner";
  })();
  const csv = (s: string | null | undefined) =>
    (s ?? "").split(",").map((p) => p.trim()).filter(Boolean);

  const [activeLevel, setActiveLevel] = useState<PuzzleLevel>(initialLevel);
  // Multi-select theme/opening filters. The sidebar is the single source of
  // truth — every chip there is a checkbox, the active-pills strip in the
  // main header reflects this state too.
  const [selectedThemes, setSelectedThemes]     = useState<string[]>(() =>
    csv(searchParams?.get("themes")),
  );
  const [selectedOpenings, setSelectedOpenings] = useState<string[]>(() =>
    csv(searchParams?.get("openings")),
  );
  const [themeGroups, setThemeGroups]           = useState<ThemeGroupMeta[]>([]);
  const [openings, setOpenings]                 = useState<OpeningMeta[]>([]);
  // Sidebar groups: only Recommended starts expanded. Themes/openings keys
  // are `themes:<groupId>` and `openings:<color>`.
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>(
    () => ({ "themes:recommended": true }),
  );
  // Mobile drawer toggle — sidebar is hidden < lg, opens as sheet on tap.
  const [filtersDrawerOpen, setFiltersDrawerOpen] = useState(false);
  // Search state was removed in pass 6 polish — searching by puzzle ID is
  // rarely useful for personal training, and theme keyword search just
  // duplicates what the sidebar already exposes.
  const [sort, setSort]               = useState<PuzzleSort>(() =>
    normalizeSort(searchParams?.get("sort")),
  );
  const [progressFilter, setProgressFilter] = useState<PuzzleProgressFilter>("all");
  const [page, setPage]               = useState(() => {
    const n = parseInt(searchParams?.get("page") ?? "", 10);
    return Number.isFinite(n) && n >= 1 ? n : 1;
  });
  const [puzzles, setPuzzles]         = useState<LibraryPuzzle[]>([]);
  const [total, setTotal]             = useState(0);
  const [totalIsCapped, setTotalIsCapped] = useState(false);
  const [levelGrandTotal, setLevelGrandTotal] = useState(0);
  const [solvedCount, setSolvedCount] = useState(0);
  const [solvedIds, setSolvedIds]     = useState<Set<string>>(() => new Set());
  const [loading, setLoading]         = useState(false);
  const [loadError, setLoadError]     = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const fetchEpochRef = useRef(0);

  // Solved/unsolved progress filter is now single-user via progress.sqlite,
  // no auth required — the legacy reset-on-logout effect was removed.

  // Reload theme + opening counts whenever the active difficulty changes.
  // Counts on chips should reflect "Fork at beginner" not "Fork overall".
  useEffect(() => {
    let alive = true;
    fetchThemesMeta(activeLevel)
      .then((g) => { if (alive) setThemeGroups(g); })
      .catch((e) => console.warn("[puzzle-library] themes meta:", e));
    fetchOpeningsMeta(activeLevel)
      .then((o) => { if (alive) setOpenings(o); })
      .catch((e) => console.warn("[puzzle-library] openings meta:", e));
    return () => { alive = false; };
  }, [activeLevel]);

  // ── Push filter state to URL (one-way) ──────────────────────────────────
  // Avoid running on the very first render — the initial URL is already
  // canonical (we read from it). This prevents an unnecessary history entry
  // on mount.
  const didMountRef = useRef(false);
  useEffect(() => {
    if (!didMountRef.current) { didMountRef.current = true; return; }
    const params = new URLSearchParams();
    if (activeLevel !== "beginner") params.set("level", activeLevel);
    if (selectedThemes.length) params.set("themes", selectedThemes.join(","));
    if (selectedOpenings.length) params.set("openings", selectedOpenings.join(","));
    if (sort !== "popular") params.set("sort", sort);
    if (page !== 1) params.set("page", String(page));
    const qs = params.toString();
    router.replace(`${pathname}${qs ? `?${qs}` : ""}`, { scroll: false });
  }, [activeLevel, selectedThemes, selectedOpenings, sort, page, pathname, router]);

  const load = useCallback(
    async (
      lvl: PuzzleLevel,
      themes: string[],
      ops: string[],
      sortKey: PuzzleSort,
      pageNum: number,
      progress: PuzzleProgressFilter,
    ) => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      const epoch = ++fetchEpochRef.current;
      const offset = (pageNum - 1) * LIBRARY_PAGE_SIZE;

      setLoading(true);
      setLoadError(null);
      setPuzzles([]);
      try {
        const params = new URLSearchParams({
          level: lvl,
          limit: String(LIBRARY_PAGE_SIZE),
          offset: String(offset),
          sort: sortKey,
          progress,
        });
        if (themes.length) params.set("themes", themes.join(","));
        if (ops.length) params.set("openings", ops.join(","));
        const res = await authFetch(`/api/chess/puzzles/library?${params}`, { signal: ctrl.signal });
        const data = await res.json() as {
          items: LibraryPuzzle[];
          total: number;
          totalIsCapped?: boolean;
          error?: string;
          levelGrandTotal?: number;
          solvedCount?: number;
          solvedPuzzleIds?: string[];
        };
        if (ctrl.signal.aborted || epoch !== fetchEpochRef.current) return;

        if (!res.ok) {
          setLoadError(data.error ?? "Could not load puzzles.");
          setTotal(0);
          setTotalIsCapped(false);
          return;
        }

        const filtered = data.items.filter((p) => p.level === lvl);
        setPuzzles(filtered);
        setTotal(data.total);
        setTotalIsCapped(!!data.totalIsCapped);
        if (typeof data.levelGrandTotal === "number") setLevelGrandTotal(data.levelGrandTotal);
        // Solved tracking is single-user via progress.sqlite, no auth required.
        if (typeof data.solvedCount === "number") setSolvedCount(data.solvedCount);
        if (Array.isArray(data.solvedPuzzleIds)) setSolvedIds(new Set(data.solvedPuzzleIds));
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        if (epoch === fetchEpochRef.current) {
          setLoadError("Could not load puzzles. Check your connection and try again.");
          setTotal(0);
        }
      } finally {
        if (!ctrl.signal.aborted && epoch === fetchEpochRef.current) setLoading(false);
      }
    },
    [user],
  );

  // Stringified arrays for stable equality comparisons in filterRef.
  const themesKey = selectedThemes.slice().sort().join(",");
  const openingsKey = selectedOpenings.slice().sort().join(",");
  const filterRef = useRef<{
    activeLevel: PuzzleLevel;
    themesKey: string;
    openingsKey: string;
    sort: PuzzleSort;
    progressFilter: PuzzleProgressFilter;
  } | null>(null);
  useEffect(() => {
    const prev = filterRef.current;
    const filtersChanged =
      prev === null ||
      prev.activeLevel !== activeLevel ||
      prev.themesKey !== themesKey ||
      prev.openingsKey !== openingsKey ||
      prev.sort !== sort ||
      prev.progressFilter !== progressFilter;

    if (filtersChanged && page !== 1) {
      setPage(1);
      return;
    }

    filterRef.current = { activeLevel, themesKey, openingsKey, sort, progressFilter };
    void load(activeLevel, selectedThemes, selectedOpenings, sort, page, progressFilter);
  }, [activeLevel, selectedThemes, selectedOpenings, themesKey, openingsKey, sort, progressFilter, page, load, user]);

  useEffect(() => {
    if (total <= 0) return;
    const tp = Math.max(1, Math.ceil(total / LIBRARY_PAGE_SIZE));
    if (page > tp) setPage(tp);
  }, [total, page]);

  // ── Reload on tab/return-to-page ─────────────────────────────────────────
  // After solving a puzzle the user navigates back to the library and
  // expects to see the new solved checkmark + bumped progress count.
  // PuzzleLibrary's React state is preserved across browser back / bfcache
  // restore, so the existing filter-driven load() effect doesn't re-run.
  // Listen for visibilitychange + pageshow.persisted and force a fresh
  // fetch using the current filter state.
  const loadRef = useRef(load);
  loadRef.current = load;
  const filterStateRef = useRef({
    activeLevel,
    selectedThemes,
    selectedOpenings,
    sort,
    page,
    progressFilter,
  });
  filterStateRef.current = {
    activeLevel,
    selectedThemes,
    selectedOpenings,
    sort,
    page,
    progressFilter,
  };
  useEffect(() => {
    const refresh = () => {
      const s = filterStateRef.current;
      void loadRef.current(
        s.activeLevel,
        s.selectedThemes,
        s.selectedOpenings,
        s.sort,
        s.page,
        s.progressFilter,
      );
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) refresh();
    };
    const onPuzzleProgress = () => {
      refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener(CHESS_PUZZLE_PROGRESS_EVENT, onPuzzleProgress);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener(CHESS_PUZZLE_PROGRESS_EVENT, onPuzzleProgress);
    };
  }, []);

  const totalPages = Math.max(1, Math.ceil(total / LIBRARY_PAGE_SIZE) || 1);
  const safePage = Math.min(page, totalPages);
  const rangeStart = total === 0 ? 0 : (safePage - 1) * LIBRARY_PAGE_SIZE + 1;
  const rangeEnd = total === 0 ? 0 : Math.min(safePage * LIBRARY_PAGE_SIZE, total);
  const visiblePages = puzzleVisiblePages(safePage, totalPages);

  const formattedTotal = totalIsCapped ? `${total.toLocaleString()}+` : total.toLocaleString();
  const progressPct =
    levelGrandTotal > 0
      ? Math.min(100, Math.round((solvedCount / levelGrandTotal) * 1000) / 10)
      : 0;

  // Map theme key → group id, derived from themeGroups state. Used by tag
  // colour lookup so a tag's chip colour reflects its group (mates=red,
  // phases=sky, motifs=zinc, etc.) rather than substring heuristics.
  const themeToGroup = useMemo(() => {
    const m = new Map<string, string>();
    for (const g of themeGroups) for (const t of g.themes) m.set(t.key, g.id);
    return m;
  }, [themeGroups]);

  return (
    <div className="flex flex-1 flex-col">
      {/* Slim page header — Back + title + Stats link. Difficulty moved
           into the sidebar (a radio group at the top), so the level tabs
           that used to live here are gone. */}
      <div className="flex items-center gap-2 border-b border-zinc-200 px-4 py-2 dark:border-zinc-800">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Puzzles
        </h1>
        <span className="font-mono text-[11px] text-zinc-400">
          ({LEVEL_LABELS[activeLevel]})
        </span>
        <Link
          href="/chess/stats"
          className="ml-auto inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          <Trophy className="h-3.5 w-3.5" />
          Stats
        </Link>
      </div>

      {/* ── 2-column layout: filter sidebar + puzzle grid main ───────────
           Sidebar is sticky-left at lg+, becomes a slide-in drawer on mobile.
           Filters live entirely in the sidebar; the main column header is
           reserved for the things you change *while* browsing (search,
           sort, status, active-filter pills you can dismiss). */}
      <div className="flex min-h-0 flex-1">
        {/* Mobile drawer backdrop */}
        {filtersDrawerOpen && (
          <div
            className="fixed inset-0 z-30 bg-black/40 lg:hidden"
            onClick={() => setFiltersDrawerOpen(false)}
            aria-hidden
          />
        )}

        {/* SIDEBAR */}
        <aside
          className={`fixed inset-y-0 left-0 z-40 w-72 overflow-y-auto border-r border-zinc-200 bg-white px-4 py-4 transition-transform dark:border-zinc-800 dark:bg-zinc-900 lg:static lg:inset-auto lg:z-auto lg:flex lg:w-[280px] lg:translate-x-0 lg:flex-col ${
            filtersDrawerOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
          } ${filtersDrawerOpen ? "" : "pointer-events-none lg:pointer-events-auto"}`}
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Filters
            </p>
            <div className="flex items-center gap-2">
              {(selectedThemes.length > 0 || selectedOpenings.length > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedThemes([]);
                    setSelectedOpenings([]);
                    setPage(1);
                  }}
                  className="text-[11px] font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                >
                  Clear all
                </button>
              )}
              <button
                type="button"
                onClick={() => setFiltersDrawerOpen(false)}
                className="text-zinc-400 lg:hidden"
                aria-label="Close filters"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Difficulty — single-select radio group. Lives at the top of the
               sidebar (above the theme groups) so it's visually obvious it
               scopes everything below it. Switching difficulty re-fetches
               counts for the new bucket. */}
          <div className="border-t border-zinc-100 py-2 first:border-t-0 dark:border-zinc-800">
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
              Difficulty
            </p>
            <div className="flex flex-col gap-0.5">
              {levels.map((lvl) => (
                <label
                  key={lvl}
                  className={`flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-xs ${
                    activeLevel === lvl
                      ? "bg-emerald-50 font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                      : "text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  }`}
                >
                  <input
                    type="radio"
                    name="difficulty"
                    checked={activeLevel === lvl}
                    onChange={() => {
                      setActiveLevel(lvl);
                      setPage(1);
                    }}
                    className="h-3.5 w-3.5 shrink-0 border-zinc-300 text-emerald-600 focus:ring-1 focus:ring-emerald-500"
                  />
                  <span>{LEVEL_LABELS[lvl]}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Theme group sections */}
          {themeGroups.map((g) => {
            const sectionId = `themes:${g.id}`;
            const expanded = !!expandedSections[sectionId];
            const groupSelectedCount = g.themes.filter((t) =>
              selectedThemes.includes(t.key),
            ).length;
            return (
              <div key={g.id} className="border-t border-zinc-100 py-2 first:border-t-0 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedSections((s) => ({ ...s, [sectionId]: !s[sectionId] }))
                  }
                  className="flex w-full items-center justify-between text-left text-[11px] font-semibold uppercase tracking-wider text-zinc-700 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100"
                >
                  <span className="flex items-center gap-1.5">
                    {g.name}
                    {groupSelectedCount > 0 && (
                      <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] normal-case tracking-normal text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                        {groupSelectedCount}
                      </span>
                    )}
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${expanded ? "rotate-180" : ""}`}
                  />
                </button>
                {expanded && (
                  <div className="mt-2 flex flex-col gap-0.5">
                    {g.themes.map((t) => {
                      const checked = selectedThemes.includes(t.key);
                      const disabled = t.count === 0 && !checked;
                      return (
                        <label
                          key={t.key}
                          title={t.description}
                          className={`flex items-center justify-between gap-2 rounded-md px-1.5 py-1 text-xs ${
                            disabled
                              ? "cursor-not-allowed text-zinc-300 dark:text-zinc-600"
                              : "cursor-pointer text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800"
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={disabled}
                              onChange={() => {
                                setSelectedThemes((cur) =>
                                  checked
                                    ? cur.filter((k) => k !== t.key)
                                    : [...cur, t.key],
                                );
                                setPage(1);
                              }}
                              className="h-3.5 w-3.5 shrink-0 rounded border-zinc-300 text-emerald-600 focus:ring-1 focus:ring-emerald-500 dark:border-zinc-600 dark:bg-zinc-800"
                            />
                            <span className="truncate">{t.name}</span>
                          </span>
                          <span className="shrink-0 font-mono text-[10px] opacity-60">
                            {t.count.toLocaleString()}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {/* Openings sections — split by colour, with variations nested */}
          {openings.length > 0 &&
            (["white", "black"] as const).map((color) => {
              const list = openings.filter((o) => o.color === color);
              if (list.length === 0) return null;
              const sectionId = `openings:${color}`;
              const expanded = !!expandedSections[sectionId];
              const allKeys = list.flatMap((o) => [o.key, ...o.variations.map((v) => v.key)]);
              const selectedCount = allKeys.filter((k) => selectedOpenings.includes(k)).length;
              return (
                <div key={color} className="border-t border-zinc-100 py-2 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedSections((s) => ({ ...s, [sectionId]: !s[sectionId] }))
                    }
                    className="flex w-full items-center justify-between text-left text-[11px] font-semibold uppercase tracking-wider text-zinc-700 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100"
                  >
                    <span className="flex items-center gap-1.5">
                      Openings — {color === "white" ? "White" : "Black"}
                      {selectedCount > 0 && (
                        <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] normal-case tracking-normal text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                          {selectedCount}
                        </span>
                      )}
                    </span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${expanded ? "rotate-180" : ""}`}
                    />
                  </button>
                  {expanded && (
                    <div className="mt-2 flex flex-col gap-2">
                      {list.map((o) => {
                        const checkedFamily = selectedOpenings.includes(o.key);
                        const disabledFamily = o.count === 0 && !checkedFamily;
                        return (
                          <div key={o.key} className="flex flex-col gap-0.5">
                            <label
                              className={`flex items-center justify-between gap-2 rounded-md px-1.5 py-1 text-xs ${
                                disabledFamily
                                  ? "cursor-not-allowed text-zinc-300 dark:text-zinc-600"
                                  : "cursor-pointer font-medium text-zinc-700 hover:bg-zinc-50 dark:text-zinc-200 dark:hover:bg-zinc-800"
                              }`}
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={checkedFamily}
                                  disabled={disabledFamily}
                                  onChange={() => {
                                    setSelectedOpenings((cur) =>
                                      checkedFamily
                                        ? cur.filter((k) => k !== o.key)
                                        : [...cur, o.key],
                                    );
                                    setPage(1);
                                  }}
                                  className="h-3.5 w-3.5 shrink-0 rounded border-zinc-300 text-emerald-600 focus:ring-1 focus:ring-emerald-500 dark:border-zinc-600 dark:bg-zinc-800"
                                />
                                <span className="truncate">{o.family}</span>
                              </span>
                              <span className="shrink-0 font-mono text-[10px] opacity-60">
                                {o.count.toLocaleString()}
                              </span>
                            </label>
                            {o.variations.length > 0 && (
                              <div className="flex flex-col gap-0.5 pl-5">
                                {o.variations.map((v) => {
                                  const checkedV = selectedOpenings.includes(v.key);
                                  const disabledV = v.count === 0 && !checkedV;
                                  return (
                                    <label
                                      key={v.key}
                                      className={`flex items-center justify-between gap-2 rounded-md px-1.5 py-0.5 text-[11px] ${
                                        disabledV
                                          ? "cursor-not-allowed text-zinc-300 dark:text-zinc-600"
                                          : "cursor-pointer text-zinc-500 hover:bg-zinc-50 dark:text-zinc-400 dark:hover:bg-zinc-800"
                                      }`}
                                    >
                                      <span className="flex min-w-0 items-center gap-2">
                                        <input
                                          type="checkbox"
                                          checked={checkedV}
                                          disabled={disabledV}
                                          onChange={() => {
                                            setSelectedOpenings((cur) =>
                                              checkedV
                                                ? cur.filter((k) => k !== v.key)
                                                : [...cur, v.key],
                                            );
                                            setPage(1);
                                          }}
                                          className="h-3 w-3 shrink-0 rounded border-zinc-300 text-emerald-600 focus:ring-1 focus:ring-emerald-500 dark:border-zinc-600 dark:bg-zinc-800"
                                        />
                                        <span className="truncate">{v.name}</span>
                                      </span>
                                      <span className="shrink-0 font-mono text-[9px] opacity-50">
                                        {v.count.toLocaleString()}
                                      </span>
                                    </label>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
        </aside>

        {/* MAIN COLUMN */}
        <main className="flex min-h-0 min-w-0 flex-1 flex-col">
          {/* Sticky header: Filters btn (mobile) + search + status + sort,
               then active-filter pills (only when there are active filters). */}
          <div className="sticky top-0 z-10 border-b border-zinc-100 bg-white/95 px-4 py-2 backdrop-blur-sm dark:border-zinc-800 dark:bg-zinc-900/95">
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
              <button
                type="button"
                onClick={() => setFiltersDrawerOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 lg:hidden dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <Filter className="h-4 w-4" />
                Filters
                {(selectedThemes.length + selectedOpenings.length) > 0 && (
                  <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                    {selectedThemes.length + selectedOpenings.length}
                  </span>
                )}
              </button>
              {/* Pagination strip lives in the sticky header so the user
                  can move through 1.7 M beginner puzzles without scrolling
                  the grid first. Smart variant: when totalPages exceeds
                  PAGINATION_NUMBERED_LIMIT (50), the numbered jump-to is
                  replaced with Prev / Random / Next — 84 K page numbers
                  is noise, "give me a different puzzle" is the real
                  use-case. */}
              <PaginationStrip
                rangeStart={rangeStart}
                rangeEnd={rangeEnd}
                total={total}
                totalIsCapped={totalIsCapped}
                safePage={safePage}
                totalPages={totalPages}
                loading={loading}
                onPrev={() => setPage((p) => Math.max(1, p - 1))}
                onNext={() =>
                  setPage((p) => (totalIsCapped ? p + 1 : Math.min(totalPages, p + 1)))
                }
                onRandom={() => {
                  if (totalPages <= 1) return;
                  const r = 1 + Math.floor(Math.random() * totalPages);
                  setPage(r);
                }}
                onJump={(n) => setPage(n)}
                puzzlesOnPage={puzzles.length}
                pageSize={LIBRARY_PAGE_SIZE}
              />
              <div className="flex shrink-0 items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-700 dark:bg-zinc-800/80">
                {(["all", "unsolved", "solved"] as const).map((pf) => (
                  <button
                    key={pf}
                    type="button"
                    onClick={() => {
                      setProgressFilter(pf);
                      setPage(1);
                    }}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold capitalize transition disabled:cursor-not-allowed disabled:opacity-40 ${
                      progressFilter === pf
                        ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-100"
                        : "text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200"
                    }`}
                  >
                    {pf === "all" ? "All" : pf === "unsolved" ? "Unsolved" : "Solved"}
                  </button>
                ))}
              </div>
              <label className="sr-only" htmlFor="puzzle-library-sort">
                Sort puzzles
              </label>
              <select
                id="puzzle-library-sort"
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value as PuzzleSort);
                  setPage(1);
                }}
                className="shrink-0 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-800 focus:outline-none focus:ring-2 focus:ring-zinc-200 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:focus:ring-zinc-800"
              >
                <option value="popular">Popular</option>
                <option value="random">Random</option>
                <option value="hardest">Hardest</option>
                <option value="easiest">Easiest</option>
              </select>
            </div>

            {/* Active filter pills — click × to remove a single filter. */}
            {(selectedThemes.length > 0 || selectedOpenings.length > 0) && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {selectedThemes.map((k) => {
                  const meta = themeGroups.flatMap((g) => g.themes).find((t) => t.key === k);
                  return (
                    <button
                      key={`t:${k}`}
                      type="button"
                      onClick={() => {
                        setSelectedThemes((cur) => cur.filter((x) => x !== k));
                        setPage(1);
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
                    >
                      {meta?.name ?? k}
                      <X className="h-3 w-3" />
                    </button>
                  );
                })}
                {selectedOpenings.map((k) => {
                  // Look up family or variation by key.
                  const flat = openings.flatMap((o) => [
                    { key: o.key, label: o.family },
                    ...o.variations.map((v) => ({ key: v.key, label: v.name })),
                  ]);
                  const meta = flat.find((x) => x.key === k);
                  return (
                    <button
                      key={`o:${k}`}
                      type="button"
                      onClick={() => {
                        setSelectedOpenings((cur) => cur.filter((x) => x !== k));
                        setPage(1);
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-700 hover:bg-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:hover:bg-sky-900/50"
                    >
                      {meta?.label ?? k}
                      <X className="h-3 w-3" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

      {/* Progress bar — always shown so the difficulty's grand total stays
           visible even before any attempts have been recorded. solvedCount
           wires to progress.sqlite in pass 5; until then it sits at 0. */}
      {levelGrandTotal > 0 && (
        <div className="px-4 pt-2 pb-1">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-600 dark:text-zinc-300">
            <span>
              {solvedCount.toLocaleString()} / {levelGrandTotal.toLocaleString()}{" "}
              {LEVEL_LABELS[activeLevel]} puzzles solved
            </span>
            <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
              {progressPct}%
            </span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Showing-range + page info now lives in the sticky pagination
           strip up top, so this row only surfaces empty / loading state. */}
      {loading && total === 0 ? (
        <p className="px-4 pb-2 pt-2 text-xs text-zinc-500 dark:text-zinc-400">Loading…</p>
      ) : total === 0 ? (
        <p className="px-4 pb-2 pt-2 text-xs text-zinc-500 dark:text-zinc-400">No puzzles match your filters.</p>
      ) : null}

      {loadError && (
        <div className="mx-4 flex flex-col items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-center dark:border-red-900/40 dark:bg-red-950/30">
          <p className="text-sm font-medium text-red-800 dark:text-red-200">{loadError}</p>
          <button
            type="button"
            onClick={() => {
              setPage(1);
              void load(activeLevel, selectedThemes, selectedOpenings, sort, 1, progressFilter);
            }}
            className="rounded-xl bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
          >
            Retry
          </button>
        </div>
      )}

      {/* Compact text-only puzzle cards. The mini chess board preview was
           dropped per UX feedback — at thumbnail size it's not legible and
           consumes most of the card height. The whole card is now a single
           clickable button so the user doesn't have to aim at a sub-control. */}
      <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {puzzles.map((p, i) => {
          const isSolved = solvedIds.has(p.id);
          // Pick up to 3 representative themes (skip very generic ones if
          // we have specific themes to show). Then up to 1 opening tag.
          const themeTags = p.themes.slice(0, 3);
          // Decorated puzzle items from the new API include `openings`. Older
          // legacy paths might not — fall back to empty.
          const openingTags =
            (p as LibraryPuzzle & { openings?: string[] }).openings?.slice(0, 1) ?? [];
          // Look up display name for the opening tag. Most puzzle tags
          // are sub-variations our curated openings.json doesn't carry —
          // fall back to underscore-strip so the chip never reads
          // "Bishops_Opening_Bercus_Variation".
          const openingDisplay = openingTags.map((k) => {
            const flat = openings.flatMap((o) => [
              { key: o.key, label: o.family },
              ...o.variations.map((v) => ({ key: v.key, label: v.name })),
            ]);
            return flat.find((x) => x.key === k)?.label ?? k.replace(/_/g, " ");
          });
          return (
            <button
              key={p.id}
              type="button"
              onClick={() =>
                onSolve(p, {
                  level: activeLevel,
                  themes: selectedThemes,
                  openings: selectedOpenings,
                  sort,
                  page: safePage,
                  index: i,
                  pageItems: [...puzzles],
                  total,
                })
              }
              className={`group flex min-h-[120px] flex-col items-stretch gap-2 rounded-xl border bg-white p-3 text-left transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md dark:bg-zinc-900 ${
                isSolved
                  ? "border-emerald-200 dark:border-emerald-900/50"
                  : "border-zinc-200 dark:border-zinc-700"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                {/* Big rating badge — the dominant feature of the card. */}
                <span className="inline-flex items-baseline gap-1 font-mono text-2xl font-black leading-none text-zinc-800 dark:text-zinc-100">
                  <Star className="h-4 w-4 self-center fill-amber-400 text-amber-400" aria-hidden />
                  {p.rating}
                </span>
                {isSolved ? (
                  <span
                    className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-white shadow-sm ring-2 ring-white dark:ring-zinc-900"
                    aria-label="Solved"
                  >
                    <Check className="h-3 w-3 stroke-[3]" />
                  </span>
                ) : (
                  <span className="font-mono text-[10px] text-zinc-300 dark:text-zinc-600">
                    #{p.id}
                  </span>
                )}
              </div>
              <div>
                <span
                  className={`inline-block rounded-full px-1.5 py-0.5 text-[10px] font-medium ${LEVEL_COLORS[p.level]}`}
                >
                  {LEVEL_LABELS[p.level]}
                </span>
              </div>
              {themeTags.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {themeTags.map((t) => (
                    <span
                      key={t}
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${puzzleTagAccentClasses(t, themeToGroup)}`}
                    >
                      {t}
                    </span>
                  ))}
                </div>
              )}
              {openingDisplay.length > 0 && (
                <p className="truncate text-[11px] italic text-zinc-500 dark:text-zinc-400">
                  {openingDisplay.join(", ")}
                </p>
              )}
            </button>
          );
        })}
        {loading &&
          puzzles.length === 0 &&
          Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="flex min-h-[120px] flex-col gap-2 rounded-xl border border-zinc-100 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900/50"
            >
              <div className="h-7 w-20 animate-pulse rounded bg-zinc-200 dark:bg-zinc-700" />
              <div className="h-4 w-16 animate-pulse rounded-full bg-zinc-200 dark:bg-zinc-700" />
              <div className="h-3 w-32 animate-pulse rounded bg-zinc-200 dark:bg-zinc-700" />
            </div>
          ))}
      </div>

        </main>
      </div>
    </div>
  );
}

// Hint copy now lives in lib/puzzleHints.ts (THEME_INFO) and powers the
// progressive 3-level hint flow inside PuzzleSolve.

// ─── Puzzle Solve ─────────────────────────────────────────────────────────────

function isGamePuzzle(
  puzzle: LibraryPuzzle | BuiltInPuzzle,
): puzzle is GamePuzzleAsLibrary {
  return !("title" in puzzle) && puzzle.id.startsWith("gp_");
}

export function PuzzleSolve({ puzzle, onBack, onNextPuzzle }: {
  puzzle: LibraryPuzzle | BuiltInPuzzle;
  onBack: () => void;
  onNextPuzzle?: () => void | Promise<void>;
}) {
  const [nextPuzzleLoading, setNextPuzzleLoading] = useState(false);
  const isLibrary = !("title" in puzzle);
  const isGame = isLibrary && isGamePuzzle(puzzle as LibraryPuzzle);
  const gamePuzzle = isGame ? (puzzle as GamePuzzleAsLibrary) : null;
  const setupMoveRaw = isLibrary ? (puzzle as LibraryPuzzle).moves[0] : null;
  const setupMove =
    typeof setupMoveRaw === "string" && setupMoveRaw.trim().length >= 4
      ? setupMoveRaw.trim()
      : null;
  const solMoves  = isLibrary
    ? (puzzle as LibraryPuzzle).moves.slice(1)
    : (puzzle as BuiltInPuzzle).solutionMoves;

  const playFens = useMemo(() => {
    try {
      const b = new Chess(puzzle.fen);
      if (setupMove) {
        b.move({
          from: setupMove.slice(0, 2),
          to: setupMove.slice(2, 4),
          promotion: setupMove[4] ?? "q",
        });
      }
      const out: string[] = [b.fen()];
      for (const uci of solMoves) {
        const m = b.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci[4] ?? "q",
        });
        if (!m) break;
        out.push(b.fen());
      }
      return out;
    } catch {
      return [puzzle.fen];
    }
  }, [puzzle.fen, setupMove, solMoves]);

  const [chess]     = useState(() => new Chess(puzzle.fen));
  const [fen, setFen]                     = useState(puzzle.fen);
  const [moveIdx, setMoveIdx]             = useState(0);
  const [result, setResult]               = useState<"idle" | "wrong" | "solved">("idle");
  /** Progressive hint reveal: 0 = none, 1..HINT_MAX_LEVEL = revealed levels. */
  const [hintLevel, setHintLevel]         = useState(0);
  const [lastMove, setLastMove]           = useState<[string, string] | null>(null);
  const [wrongSquares, setWrongSquares]   = useState<[string, string] | null>(null);
  const [wrongExpl, setWrongExpl]         = useState("");
  const [wrongAiHint, setWrongAiHint]     = useState("");
  const [lastTriedUci, setLastTriedUci]   = useState<string | null>(null);
  /** Game puzzle: lesson (best move / why) only after Give up. */
  const [answerRevealed, setAnswerRevealed] = useState(false);
  const [loadingWrong, setLoadingWrong]   = useState(false);
  const [gameLessonAi, setGameLessonAi]   = useState<{
    whyWrong: string;
    whyBest: string;
  } | null>(null);
  const [loadingGameLesson, setLoadingGameLesson] = useState(false);
  /** null = board follows live play; number = replay `playFens` index for ← / →. */
  const [replayCursor, setReplayCursor]   = useState<number | null>(null);
  const [muted, setMuted]                 = useState(false);
  const mutedRef = useRef(muted);
  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);
  const [moveArrows, setMoveArrows]       = useState<ChessboardArrow[]>([]);
  const [lastMoveSide, setLastMoveSide]   = useState<"user" | "opponent" | null>(null);
  const [boardShake, setBoardShake]       = useState(false);
  const wrongArrowClearRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shakeClearRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wrongExplGenRef = useRef(0);
  const libraryWrongAttemptsRef = useRef(0);
  const [wrongAttempts, setWrongAttempts] = useState(0);
  // Used to compute durationMs in the attempt log: time from the first
  // render of this puzzle until the result is decided (solved or wrong).
  const startedAtRef = useRef<number>(Date.now());

  // FEN at the moment the player is about to move (before their drop)
  const fenBeforeDropRef = useRef(puzzle.fen);
  const chessRef = useRef(chess);
  chessRef.current = chess;
  const { chip: moveAnnounceChip, announce: announceMove } = useChessMoveAnnouncement();
  const coarsePointer = useCoarsePointer();

  const fenTurn      = puzzle.fen.split(" ")[1] as "w" | "b";
  const playerColor  = (setupMove
    ? (fenTurn === "w" ? "black" : "white")
    : (fenTurn === "w" ? "white" : "black")) as "white" | "black";

  const maxReplayIdx = result === "solved" ? playFens.length - 1 : moveIdx;
  const replayAtLiveTip = replayCursor === null || replayCursor === moveIdx;
  const boardFen =
    replayCursor !== null ? (playFens[replayCursor] ?? fen) : fen;

  function goReplayPrev() {
    setReplayCursor((prev) => {
      if (prev === null) {
        if (moveIdx <= 0) return null;
        return moveIdx - 1;
      }
      return prev <= 0 ? 0 : prev - 1;
    });
  }

  function goReplayNext() {
    setReplayCursor((prev) => {
      const cap = result === "solved" ? playFens.length - 1 : moveIdx;
      if (prev === null) return null;
      if (prev >= cap) return null;
      const n = prev + 1;
      return n >= cap ? null : n;
    });
  }

  const canReplayPrev = moveIdx > 0 && ((replayCursor ?? moveIdx) > 0);
  const canReplayNext =
    replayCursor !== null && replayCursor < maxReplayIdx;

  function clearWrongArrowTimer() {
    if (wrongArrowClearRef.current) {
      clearTimeout(wrongArrowClearRef.current);
      wrongArrowClearRef.current = null;
    }
  }

  /** Auto-clear move arrows after 1s so they fade out instead of lingering. */
  const moveArrowClearRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  function scheduleMoveArrowClear() {
    if (moveArrowClearRef.current) clearTimeout(moveArrowClearRef.current);
    moveArrowClearRef.current = setTimeout(() => {
      setMoveArrows([]);
      moveArrowClearRef.current = null;
    }, 1000);
  }
  function clearMoveArrowTimer() {
    if (moveArrowClearRef.current) {
      clearTimeout(moveArrowClearRef.current);
      moveArrowClearRef.current = null;
    }
  }
  function clearShakeTimer() {
    if (shakeClearRef.current) {
      clearTimeout(shakeClearRef.current);
      shakeClearRef.current = null;
    }
  }

  useEffect(() => {
    return () => {
      clearWrongArrowTimer();
      clearShakeTimer();
      clearMoveArrowTimer();
    };
  }, []);

  // Auto-play setup move for Lichess puzzles
  useEffect(() => {
    if (!setupMove) return;
    const timer = setTimeout(() => {
      const m = chessRef.current.move({ from: setupMove.slice(0, 2), to: setupMove.slice(2, 4), promotion: setupMove[4] ?? "q" });
      if (m) {
        setFen(chessRef.current.fen());
        fenBeforeDropRef.current = chessRef.current.fen();
        setLastMove([setupMove.slice(0, 2), setupMove.slice(2, 4)]);
        setLastMoveSide("opponent");
        setMoveArrows([
          { startSquare: setupMove.slice(0, 2), endSquare: setupMove.slice(2, 4), color: PUZZLE_ARROW_OPPONENT },
        ]);
        scheduleMoveArrowClear();
        const mu = mutedRef.current;
        if (chessRef.current.isCheck()) playSound("check", mu);
        else if (m.flags.includes("c")) playSound("capture", mu);
        else playSound("move", mu);
      }
    }, 600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setupMove]);

  // Fetch wrong-move explanation from AI (non-blocking)
  async function fetchWrongExplanation(currentFen: string, wrongMove: string, attempt: number) {
    const requestId = ++wrongExplGenRef.current;
    setLoadingWrong(true);
    setWrongExpl("");
    setWrongAiHint("");
    try {
      const res = await fetch("/api/chess/puzzles/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode:       "wrong_move",
          currentFen,
          wrongMove,
          themes:     isLibrary ? (puzzle as LibraryPuzzle).themes : [],
          level:      puzzle.level,
          attempt,
          solutionMoves: solMoves.slice(moveIdx),
        }),
      });
      const data = await res.json() as { explanation: string; hint?: string };
      if (requestId !== wrongExplGenRef.current) return;
      setWrongExpl(data.explanation ?? "");
      setWrongAiHint((data.hint ?? "").trim());
    } finally {
      if (requestId === wrongExplGenRef.current) setLoadingWrong(false);
    }
  }

  const libraryPuzzleId = isLibrary ? (puzzle as LibraryPuzzle).id : "";
  const libraryThemes = isLibrary ? (puzzle as LibraryPuzzle).themes : [];
  const libraryThemesKey = libraryThemes.join("\0");

  useEffect(() => {
    libraryWrongAttemptsRef.current = 0;
    startedAtRef.current = Date.now();
    setReplayCursor(null);
    setGameLessonAi(null);
    setLoadingGameLesson(false);
    setAnswerRevealed(false);
  }, [isLibrary, libraryPuzzleId]);

  const gameLesson = useMemo(() => {
    if (!gamePuzzle) return null;
    const bestUci = gamePuzzle.moves[1] ?? "";
    return buildGamePuzzleLesson({
      fen: gamePuzzle.fen,
      playedUci: gamePuzzle.playedUci,
      bestUci,
      classification: gamePuzzle.classification,
      evalBeforeCp: gamePuzzle.evalBeforeCp,
      evalAfterCp: gamePuzzle.evalAfterCp,
      swingCp: gamePuzzle.swingCp,
      fullmove: gamePuzzle.fullmove,
      whiteName: gamePuzzle.whiteName,
      blackName: gamePuzzle.blackName,
    });
  }, [gamePuzzle]);

  async function fetchGameLessonAi() {
    if (!gamePuzzle || !gameLesson) return;
    const bestUci = gamePuzzle.moves[1] ?? "";
    const playedSan =
      (gamePuzzle.playedUci
        ? uciToSan(gamePuzzle.fen, gamePuzzle.playedUci)
        : null) ?? "your move";
    const bestSan = uciToSan(gamePuzzle.fen, bestUci) ?? bestUci;
    setLoadingGameLesson(true);
    try {
      const res = await fetch("/api/chess/puzzles/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "game_lesson",
          fen: gamePuzzle.fen,
          playedSan,
          bestSan,
          classification: gamePuzzle.classification,
          swingSummary: gameLesson.headline,
        }),
      });
      const data = (await res.json()) as { whyWrong?: string; whyBest?: string };
      setGameLessonAi({
        whyWrong: data.whyWrong?.trim() ?? "",
        whyBest: data.whyBest?.trim() ?? "",
      });
    } catch {
      setGameLessonAi(null);
    } finally {
      setLoadingGameLesson(false);
    }
  }

  function markPuzzleSolved() {
    setResult("solved");
    playSound("notify", mutedRef.current);
    void recordAttempt(true);
  }

  /** Persist a single attempt to progress.sqlite. Includes duration since
   *  this puzzle mounted and the highest hint level revealed. Called on
   *  both solved and wrong (give-up) paths. */
  async function recordAttempt(solved: boolean): Promise<void> {
    if (!isLibrary) return;
    const p = puzzle as LibraryPuzzle;
    const durationMs = Math.max(0, Date.now() - startedAtRef.current);
    try {
      const res = await authFetch(
        `/api/chess/puzzles/${encodeURIComponent(p.id)}/attempt`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            solved,
            hintsUsed: hintLevel,
            durationMs,
          }),
        },
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        dailyChess?: { value: number; completed: boolean; threshold: number };
      };
      if (data.dailyChess && typeof data.dailyChess.value === "number") {
        broadcastDailyCounterUpdate({
          counterKey: CHESS_PUZZLES_DAILY_COUNTER_KEY,
          value: data.dailyChess.value,
          taskKey: CHESS_PUZZLES_DAILY_TASK_KEY,
          completed: data.dailyChess.completed,
        });
      }
      if (typeof window !== "undefined" && solved) {
        window.dispatchEvent(
          new CustomEvent(CHESS_PUZZLE_PROGRESS_EVENT, { detail: { puzzleId: p.id } }),
        );
      }
    } catch (e) {
      // Attempts log is best-effort — a network blip shouldn't break the
      // solve flow.
      console.warn("[puzzle attempt]", e);
    }
  }

  // Hints are now fully derived from puzzle themes + the solution UCI; no
  // server-side hint fetch is needed. See lib/puzzleHints.ts.

  // ── Legal move indicators + click-to-move ─────────────────────────────────
  const { legalMoveStyles: puzzleLegalStyles, handlers: puzzleLegalHandlers, clearSelection: clearPuzzleSelection } = useChessLegalMoves(
    chessRef,
    onDrop,
    result !== "solved" && replayAtLiveTip,
  );

  function onDrop(sourceSquare: string, targetSquare: string): boolean {
    if (sourceSquare === targetSquare) return false;
    if (result === "solved") return false;
    const expectedUci = solMoves[moveIdx];
    if (!expectedUci) return false;

    const actualUci = `${sourceSquare}${targetSquare}`;
    const match = actualUci === expectedUci || actualUci === expectedUci.slice(0, 4);

    if (!match) {
      if (isLibrary) libraryWrongAttemptsRef.current += 1;
      const newAttempts = wrongAttempts + 1;
      setWrongAttempts(newAttempts);
      clearWrongArrowTimer();
      clearShakeTimer();
      setMoveArrows([
        { startSquare: sourceSquare, endSquare: targetSquare, color: PUZZLE_ARROW_WRONG },
      ]);
      setBoardShake(true);
      playSound("wrong", muted);
      wrongArrowClearRef.current = setTimeout(() => {
        setMoveArrows([]);
        wrongArrowClearRef.current = null;
      }, 1000);
      shakeClearRef.current = setTimeout(() => {
        setBoardShake(false);
        shakeClearRef.current = null;
      }, 500);

      setResult("wrong");
      setLastTriedUci(actualUci);
      if (!isGame) {
        setHintLevel((lvl) => Math.max(lvl, 1));
      }
      setWrongSquares([sourceSquare, targetSquare]);
      const fenNow = fenBeforeDropRef.current;
      fetchWrongExplanation(fenNow, actualUci, newAttempts);
      return false;
    }

    clearWrongArrowTimer();

    const ch = chessRef.current;
    const move = ch.move({
      from: sourceSquare,
      to: targetSquare,
      promotion: expectedUci[4] ?? "q",
    });
    if (!move) return false;

    setMoveArrows([
      { startSquare: sourceSquare, endSquare: targetSquare, color: PUZZLE_ARROW_USER },
    ]);
    scheduleMoveArrowClear();
    setLastMoveSide("user");

    announceMove(move, ch);

    if (ch.isCheck()) playSound("check", muted);
    else if (move.flags.includes("c")) playSound("capture", muted);
    else playSound("move", muted);

    setFen(ch.fen());
    fenBeforeDropRef.current = ch.fen();
    setLastMove([sourceSquare, targetSquare]);
    setWrongSquares(null);
    setWrongExpl("");
    setWrongAiHint("");
    setResult("idle");

    const nextIdx = moveIdx + 1;
    setMoveIdx(nextIdx);

    if (nextIdx >= solMoves.length) {
      markPuzzleSolved();
      return true;
    }

    const opponentMove = solMoves[nextIdx];
    if (opponentMove) {
      setTimeout(() => {
        const from = opponentMove.slice(0, 2);
        const to   = opponentMove.slice(2, 4);
        const m    = chessRef.current.move({
          from,
          to,
          promotion: opponentMove[4] ?? "q",
        });
        const afterOpp = nextIdx + 1;
        if (m) {
          setMoveArrows([{ startSquare: from, endSquare: to, color: PUZZLE_ARROW_OPPONENT }]);
          scheduleMoveArrowClear();
          setLastMoveSide("opponent");
          announceMove(m, chessRef.current);
          const board = chessRef.current;
          if (board.isCheck()) playSound("check", mutedRef.current);
          else if (m.flags.includes("c")) playSound("capture", mutedRef.current);
          else playSound("move", mutedRef.current);
          setFen(board.fen());
          fenBeforeDropRef.current = board.fen();
          setLastMove([from, to]);
        }
        setMoveIdx(afterOpp);
        if (afterOpp >= solMoves.length) {
          markPuzzleSolved();
        }
      }, 400);
    }
    return true;
  }

  /** Wrong drops never apply to chess.js — sync FEN and clear feedback for another attempt. */
  function handleTryAgain() {
    wrongExplGenRef.current++;
    libraryWrongAttemptsRef.current = 0;
    clearWrongArrowTimer();
    clearShakeTimer();
    clearMoveArrowTimer();
    setMoveArrows([]);
    setBoardShake(false);
    setLoadingWrong(false);
    setResult("idle");
    setWrongSquares(null);
    setWrongExpl("");
    setWrongAiHint("");
    setReplayCursor(null);
    const f = chessRef.current.fen();
    setFen(f);
    fenBeforeDropRef.current = f;
  }

  /**
   * Reveal the full solution: replays remaining solMoves on the board with a
   * 500ms delay between plies, then triggers the solved state so the
   * Next Puzzle button appears.
   */
  const giveUpRunningRef = useRef(false);
  function handleGiveUp() {
    if (giveUpRunningRef.current) return;
    giveUpRunningRef.current = true;

    // Clear wrong-state UI before replaying.
    wrongExplGenRef.current++;
    clearWrongArrowTimer();
    clearShakeTimer();
    clearMoveArrowTimer();
    setBoardShake(false);
    setLoadingWrong(false);
    setWrongSquares(null);
    setWrongExpl("");
    setWrongAiHint("");
    setReplayCursor(null);
    setMoveArrows([]);
    setResult("idle");

    // Resync chess.js to the FEN before the user's wrong drop, in case it drifted.
    chessRef.current.load(fenBeforeDropRef.current);
    setFen(fenBeforeDropRef.current);

    const playOne = (idx: number) => {
      if (idx >= solMoves.length) {
        // Done — flip to solved state visually, but log this attempt as a
        // failure (`solved: false`) since the user asked for the solution
        // rather than finding it. Hint level is whatever they had revealed.
        setResult("solved");
        playSound("notify", mutedRef.current);
        void recordAttempt(false);
        if (isGame) {
          setAnswerRevealed(true);
          void fetchGameLessonAi();
        }
        giveUpRunningRef.current = false;
        return;
      }
      const uci = solMoves[idx]!;
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const m = chessRef.current.move({ from, to, promotion: uci[4] ?? "q" });
      if (!m) {
        giveUpRunningRef.current = false;
        return;
      }
      setMoveArrows([
        {
          startSquare: from,
          endSquare: to,
          color: idx % 2 === 0 ? PUZZLE_ARROW_USER : PUZZLE_ARROW_OPPONENT,
        },
      ]);
      scheduleMoveArrowClear();
      setLastMoveSide(idx % 2 === 0 ? "user" : "opponent");
      const ch = chessRef.current;
      if (ch.isCheck()) playSound("check", mutedRef.current);
      else if (m.flags.includes("c")) playSound("capture", mutedRef.current);
      else playSound("move", mutedRef.current);
      setFen(ch.fen());
      fenBeforeDropRef.current = ch.fen();
      setLastMove([from, to]);
      setMoveIdx(idx + 1);
      setTimeout(() => playOne(idx + 1), 500);
    };

    // Tiny defer so the UI can repaint the cleared wrong-state first.
    setTimeout(() => playOne(moveIdx), 60);
  }

  function handleReset() {
    wrongExplGenRef.current++;
    libraryWrongAttemptsRef.current = 0;
    setWrongAttempts(0);
    clearWrongArrowTimer();
    clearShakeTimer();
    clearMoveArrowTimer();
    setMoveArrows([]);
    setBoardShake(false);
    setLoadingWrong(false);
    chess.load(puzzle.fen);
    setFen(puzzle.fen);
    fenBeforeDropRef.current = puzzle.fen;
    setMoveIdx(0);
    setResult("idle");
    setHintLevel(0);
    setLastMove(null);
    setLastMoveSide(null);
    setWrongSquares(null);
    setWrongExpl("");
    setWrongAiHint("");
    setAnswerRevealed(false);
    setGameLessonAi(null);
    setReplayCursor(null);
    if (setupMove) {
      setTimeout(() => {
        const m = chessRef.current.move({ from: setupMove.slice(0, 2), to: setupMove.slice(2, 4), promotion: setupMove[4] ?? "q" });
        if (m) {
          setFen(chessRef.current.fen());
          fenBeforeDropRef.current = chessRef.current.fen();
          setLastMove([setupMove.slice(0, 2), setupMove.slice(2, 4)]);
          setLastMoveSide("opponent");
          setMoveArrows([
            { startSquare: setupMove.slice(0, 2), endSquare: setupMove.slice(2, 4), color: PUZZLE_ARROW_OPPONENT },
          ]);
          scheduleMoveArrowClear();
          const mu = mutedRef.current;
          if (chessRef.current.isCheck()) playSound("check", mu);
          else if (m.flags.includes("c")) playSound("capture", mu);
          else playSound("move", mu);
        }
      }, 600);
    }
  }

  const squareStyles: Record<string, React.CSSProperties> = {};
  if (
    result !== "wrong" &&
    lastMove &&
    lastMoveSide &&
    replayCursor === null
  ) {
    Object.assign(squareStyles, squareStylesForLastMove(lastMove[0], lastMove[1], lastMoveSide));
  }
  if (replayCursor !== null && replayCursor > 0 && result !== "wrong") {
    const uci = solMoves[replayCursor - 1];
    if (uci) {
      Object.assign(
        squareStyles,
        squareStylesForLastMove(
          uci.slice(0, 2),
          uci.slice(2, 4),
          (replayCursor - 1) % 2 === 0 ? "user" : "opponent",
        ),
      );
    }
  }
  if (result === "wrong" && wrongSquares) {
    squareStyles[wrongSquares[0]] = { backgroundColor: "rgba(239, 68, 68, 0.5)" };
    squareStyles[wrongSquares[1]] = { backgroundColor: "rgba(239, 68, 68, 0.5)" };
  }

  const innerBoardShadow =
    result === "wrong"
      ? "0 0 0 2px rgba(239, 68, 68, 0.4)"
      : "0 0 0 1px rgba(0,0,0,0.08)";

  const title = "title" in puzzle
    ? puzzle.title
    : isGame && gamePuzzle
      ? `Your game · move ${gamePuzzle.fullmove}`
      : `Puzzle #${(puzzle as LibraryPuzzle).id}`;
  const level   = puzzle.level;
  const themes  = isLibrary ? (puzzle as LibraryPuzzle).themes : [];

  // ── Progressive hints (theme-derived) ──────────────────────────────────
  // Level 1: motif name. Level 2: piece + origin. Level 3: file/rank hint.
  // After level 3, the button becomes "Show solution".
  const playerSolutionUci = solMoves[moveIdx] ?? solMoves[0] ?? "";
  const playerSolutionFen = useMemo(() => {
    try {
      const b = new Chess(puzzle.fen);
      // Walk solution moves up to (but not including) the user's current ply.
      for (let i = 0; i < moveIdx && i < solMoves.length; i++) {
        b.move(solMoves[i]);
      }
      return b.fen();
    } catch {
      return puzzle.fen;
    }
  }, [puzzle.fen, moveIdx, solMoves]);

  const builtHints = useMemo<PuzzleHint[]>(() => {
    if (!playerSolutionUci || isGame) return [];
    return [
      buildLevel1Hint(themes),
      buildLevel2Hint(playerSolutionFen, playerSolutionUci),
      buildLevel3Hint(playerSolutionFen, playerSolutionUci),
    ];
  }, [themes, playerSolutionFen, playerSolutionUci, isGame]);
  const visibleHints = isGame ? [] : builtHints.slice(0, hintLevel);
  const totalPlayerMoves   = Math.max(1, Math.ceil(solMoves.length / 2));
  const currentPlayerMove  = Math.min(Math.floor(moveIdx / 2) + 1, totalPlayerMoves);
  const solMoveCount       = solMoves.length;
  const lineStepLabel      = solMoveCount === 0 ? 0 : Math.min(moveIdx + 1, solMoveCount);
  const progressPct        = result === "solved"
    ? 100
    : solMoveCount === 0
      ? 0
      : Math.round((moveIdx / solMoveCount) * 100);

  const puzzleMoveHistoryVerbose = useMemo(() => {
    if (replayCursor !== null) {
      try {
        const b = new Chess(puzzle.fen);
        if (setupMove) {
          b.move({
            from: setupMove.slice(0, 2),
            to: setupMove.slice(2, 4),
            promotion: setupMove[4] ?? "q",
          });
        }
        const hist: Move[] = [];
        for (let i = 0; i < replayCursor && i < solMoves.length; i++) {
          const u = solMoves[i]!;
          const m = b.move({
            from: u.slice(0, 2),
            to: u.slice(2, 4),
            promotion: u[4] ?? "q",
          });
          if (m) hist.push(m as Move);
        }
        return hist;
      } catch {
        return [];
      }
    }
    return chess.history({ verbose: true }) as Move[];
  }, [replayCursor, puzzle.fen, setupMove, solMoves, fen, chess]);

  const sideToMove = chess.turn();

  const showWrongFeedback =
    result === "wrong" || (wrongExpl && result === "idle");
  const wrongFeedbackPanel = showWrongFeedback ? (
    <FeedbackPanel
      variant="warning"
      icon={<X className="h-3 w-3" />}
      title="What you missed"
    >
      {loadingWrong ? (
        <span className="flex items-center gap-1 opacity-80">
          <Loader2 className="h-3 w-3 animate-spin" /> Analyzing…
        </span>
      ) : wrongExpl ? (
        <div className="space-y-1.5">
          <p>{wrongExpl}</p>
          {!isGame && wrongAiHint ? (
            <p className="border-t border-amber-200/80 pt-1.5 text-[11px] leading-snug text-amber-900/90 dark:border-amber-800/50 dark:text-amber-100/90">
              <span className="font-semibold">Nudge: </span>
              {wrongAiHint}
            </p>
          ) : null}
        </div>
      ) : (
        <p className="opacity-80">Try a stronger threat.</p>
      )}
    </FeedbackPanel>
  ) : null;

  const gameLessonPanel =
    isGame && gameLesson && answerRevealed ? (
      <div className="flex flex-col gap-2 rounded-lg border border-zinc-200 bg-zinc-50/90 px-3 py-2.5 text-[11px] leading-relaxed text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800/50 dark:text-zinc-200">
        <p>
          <span className="font-semibold text-zinc-900 dark:text-zinc-100">
            Why it was wrong:{" "}
          </span>
          {gameLessonAi?.whyWrong || gameLesson.whyWrong}
        </p>
        <p>
          <span className="font-semibold text-zinc-900 dark:text-zinc-100">
            {gameLesson.bestMoveLine}
          </span>
        </p>
        <p>
          <span className="font-semibold text-zinc-900 dark:text-zinc-100">
            Why it works:{" "}
          </span>
          {loadingGameLesson ? (
            <span className="inline-flex items-center gap-1 opacity-80">
              <Loader2 className="h-3 w-3 animate-spin" /> Refining…
            </span>
          ) : (
            gameLessonAi?.whyBest || gameLesson.whyBest
          )}
        </p>
      </div>
    ) : null;

  return (
    <BoardLayoutShell
      left={
        <div className="flex h-full min-h-0 w-full flex-col overflow-hidden">
          <button
            type="button"
            onClick={onBack}
            className="flex shrink-0 items-center gap-1 px-4 pb-1 pt-3 text-xs font-semibold text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden />
            Back
          </button>

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain px-4">
              <div className="flex flex-col gap-3 py-2">
                <SidebarTitle
                  eyebrow={isGame ? "From my game" : "Puzzle"}
                  title={title}
                />

                <SidebarState
                  tone={result === "solved" ? "done" : "user"}
                  label={result === "solved" ? "Solved" : "Your move"}
                  value={
                    <span className="flex items-center gap-2">
                      <span
                        className="inline-block shrink-0 rounded-full dark:shadow-none"
                        style={{
                          width: 14,
                          height: 14,
                          boxSizing: "border-box",
                          ...(sideToMove === "w"
                            ? { backgroundColor: "#ffffff", border: "2px solid #27272a" }
                            : { backgroundColor: "#18181b", border: "2px solid #18181b" }),
                        }}
                        aria-label={sideToMove === "w" ? "White to move" : "Black to move"}
                      />
                      <span>
                        {isGame
                          ? "One move — what should you have played?"
                          : (
                            <>
                              Find best move for{" "}
                              <span className="capitalize">{playerColor}</span>
                            </>
                          )}
                      </span>
                    </span>
                  }
                />

                {isGame ? (
                  <span
                    className={`inline-block w-fit rounded-full px-2 py-0.5 text-[11px] font-bold ${LEVEL_COLORS[level as PuzzleLevel]}`}
                  >
                    {LEVEL_LABELS[level as PuzzleLevel]}
                  </span>
                ) : (
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${LEVEL_COLORS[level as PuzzleLevel]}`}>
                        {LEVEL_LABELS[level as PuzzleLevel]}
                      </span>
                      {isLibrary ? (
                        <span className="font-mono text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">{(puzzle as LibraryPuzzle).rating}</span>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setMuted((m) => !m)}
                        className="ml-auto shrink-0 rounded p-0.5 text-zinc-500 hover:bg-zinc-200/50 dark:text-zinc-400 dark:hover:bg-zinc-700/50"
                        title={muted ? "Unmute" : "Mute"}
                      >
                        {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                    <div className="mt-2">
                      <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                        <span>
                          Moves {totalPlayerMoves === 0 ? "—" : `${currentPlayerMove}/${totalPlayerMoves}`}
                        </span>
                        <span>{progressPct}%</span>
                      </div>
                      <div className="mb-1 flex items-center justify-center gap-1">
                        <button
                          type="button"
                          title="Previous position"
                          disabled={!canReplayPrev}
                          onClick={goReplayPrev}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 transition enabled:hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-35 dark:border-zinc-600 dark:text-zinc-300 dark:enabled:hover:bg-zinc-800"
                        >
                          <ChevronLeft className="h-4 w-4" aria-hidden />
                        </button>
                        <span className="min-w-[7rem] text-center font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                          {replayCursor === null ? "Live" : `Review ${replayCursor + 1}/${playFens.length}`}
                        </span>
                        <button
                          type="button"
                          title="Next position"
                          disabled={!canReplayNext}
                          onClick={goReplayNext}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 transition enabled:hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-35 dark:border-zinc-600 dark:text-zinc-300 dark:enabled:hover:bg-zinc-800"
                        >
                          <ChevronRight className="h-4 w-4" aria-hidden />
                        </button>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700/60">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${result === "solved" ? "bg-emerald-500" : "bg-amber-400"}`}
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {result === "solved" && (
                  <div className="flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-1 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400">
                    <Crown className="h-3.5 w-3.5 shrink-0" />
                    <span className="text-[11px] font-semibold">Solved!</span>
                  </div>
                )}

                {!isGame && wrongFeedbackPanel}

                {isGame && gamePuzzle && gameLesson ? (
                  <GamePuzzleCoachChat
                    puzzle={gamePuzzle}
                    positionFen={playerSolutionFen}
                    playerColor={playerColor}
                    swingSummary={gameLesson.headline}
                    lessonContext={gameLesson.contextLine}
                    lastTriedUci={lastTriedUci}
                    solved={result === "solved"}
                  />
                ) : null}

                {/* Progressive hints — derived from puzzle.themes + solution UCI */}
                {visibleHints.length > 0 && result !== "solved" && (
                  <div className="flex flex-col gap-1.5 rounded-md border border-amber-200/80 bg-amber-50/70 px-2.5 py-2 text-[11px] leading-snug text-amber-900 dark:border-amber-800/80 dark:bg-amber-950/25 dark:text-amber-200">
                    {visibleHints.map((h) => (
                      <div key={h.level} className="flex items-start gap-1.5">
                        <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber-200 text-[9px] font-bold text-amber-800 dark:bg-amber-900 dark:text-amber-200">
                          {h.level}
                        </span>
                        <span className="min-w-0 flex-1">
                          {h.level === 1 ? (
                            <>
                              <span className="font-semibold">
                                {isGame ? h.label : `Motif: ${h.label}`}
                              </span>
                              {" — "}
                              {h.description}
                            </>
                          ) : (
                            h.text
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Hint / Show solution — progressive button. Stays
                    available after a wrong move so the player can keep
                    learning instead of being forced to give up. */}
                {result !== "solved" && !isGame && (
                  hintLevel < HINT_MAX_LEVEL ? (
                    <button
                      type="button"
                      onClick={() => setHintLevel((l) => Math.min(HINT_MAX_LEVEL, l + 1))}
                      className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 py-2 text-[12px] font-semibold text-amber-800 transition hover:bg-amber-100 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200 dark:hover:bg-amber-900/40"
                    >
                      <Lightbulb className="h-3.5 w-3.5" />
                      Hint ({hintLevel + 1}/{HINT_MAX_LEVEL})
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleGiveUp}
                      className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-transparent py-2 text-[12px] font-semibold text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-800 dark:border-zinc-600 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                    >
                      <Flag className="h-3.5 w-3.5" /> Show solution
                    </button>
                  )
                )}

              </div>
            </div>

            {result === "wrong" && (
              <div className="shrink-0 border-t border-zinc-200/80 px-4 pb-3 pt-3 dark:border-zinc-700/50">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleTryAgain}
                    style={{ backgroundColor: "#769656" }}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2.5 text-[13px] font-bold text-white shadow-sm transition hover:brightness-95"
                  >
                    <Undo2 className="h-4 w-4" /> Try again
                  </button>
                  <button
                    type="button"
                    onClick={handleGiveUp}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-transparent py-2.5 text-[13px] font-semibold text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-800 dark:border-zinc-600 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                  >
                    <Flag className="h-4 w-4" /> Give Up
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      }
      right={
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain">
          <SidebarDominant
            label={result === "solved" ? "Solved" : result === "wrong" ? "Retry" : "Puzzle"}
            value={result === "solved" ? totalPlayerMoves : currentPlayerMove || "—"}
            unit={totalPlayerMoves <= 1 ? "" : `/ ${totalPlayerMoves} moves`}
          />

          <div className="mt-3">
            <SidebarStatGrid>
              <SidebarStat
                label="Wrong"
                value={wrongAttempts}
                tone={wrongAttempts > 0 ? "danger" : "muted"}
              />
              <SidebarStat label="Progress" value={`${progressPct}%`} tone="accent" />
            </SidebarStatGrid>
          </div>

          {isGame && wrongFeedbackPanel ? (
            <div className="mt-3">{wrongFeedbackPanel}</div>
          ) : null}

          {gameLessonPanel ? <div className="mt-3">{gameLessonPanel}</div> : null}

          {/* Moves — 2-column White / Black grid */}
          <div className="mt-4">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400 dark:text-zinc-500">
              Moves
            </p>
            <div className="mt-2 pr-1">
              {puzzleMoveHistoryVerbose.length === 0 ? (
                <p className="text-xs italic text-zinc-400 dark:text-zinc-500">
                  Make a move to see the line.
                </p>
              ) : (
                (() => {
                  type Pair = { num: number; white?: Move; black?: Move; wPly?: number; bPly?: number };
                  const pairs: Pair[] = [];
                  let i = 0;
                  let num = 1;
                  if (puzzleMoveHistoryVerbose[0]?.color === "b") {
                    pairs.push({ num, black: puzzleMoveHistoryVerbose[0], bPly: 0 });
                    i = 1;
                    num++;
                  }
                  while (i < puzzleMoveHistoryVerbose.length) {
                    const w = puzzleMoveHistoryVerbose[i];
                    const b = puzzleMoveHistoryVerbose[i + 1];
                    pairs.push({
                      num,
                      white: w,
                      black: b,
                      wPly: i,
                      bPly: b ? i + 1 : undefined,
                    });
                    i += 2;
                    num++;
                  }
                  const lastPly = puzzleMoveHistoryVerbose.length - 1;
                  return (
                    <div className="grid grid-cols-[1.9rem_1fr_1fr] gap-x-1.5 gap-y-1 font-mono text-[13px] leading-5 tabular-nums">
                      {pairs.map((p) => {
                        const wCurrent = p.wPly === lastPly;
                        const bCurrent = p.bPly === lastPly;
                        return (
                          <React.Fragment key={`mv-${p.num}`}>
                            <span className="text-zinc-400 dark:text-zinc-500">{p.num}.</span>
                            <span
                              className={
                                wCurrent
                                  ? "rounded bg-emerald-100 px-1.5 font-bold text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-200"
                                  : "px-1.5 font-semibold text-zinc-700 dark:text-zinc-200"
                              }
                            >
                              {p.white?.san ?? ""}
                            </span>
                            <span
                              className={
                                bCurrent
                                  ? "rounded bg-emerald-100 px-1.5 font-bold text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-200"
                                  : "px-1.5 font-semibold text-zinc-700 dark:text-zinc-200"
                              }
                            >
                              {p.black?.san ?? ""}
                            </span>
                          </React.Fragment>
                        );
                      })}
                    </div>
                  );
                })()
              )}
            </div>
          </div>

          {/* Themes */}
          {themes.length > 0 && (
            <div className="mt-3 shrink-0 border-t border-zinc-200/80 pt-3 dark:border-zinc-700/50">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400 dark:text-zinc-500">
                Themes
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {themes.map((t) => (
                  <span
                    key={t}
                    className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                  >
                    {t}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Reset + Next puzzle (Next only after solving) */}
          <div className="mt-3 flex shrink-0 gap-1.5">
            <SidebarButton
              variant="secondary"
              onClick={handleReset}
              title="Reset puzzle"
              className={result === "solved" ? "" : "flex-1"}
            >
              <RefreshCw className="h-4 w-4" />
              {result !== "solved" && <span>Reset</span>}
            </SidebarButton>
            {result === "solved" && (
              <button
                type="button"
                disabled={nextPuzzleLoading}
                onClick={async () => {
                  if (onNextPuzzle) {
                    setNextPuzzleLoading(true);
                    try {
                      await onNextPuzzle();
                    } finally {
                      setNextPuzzleLoading(false);
                    }
                  } else {
                    onBack();
                  }
                }}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#5d8a4e] px-3 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#4d7c3f] disabled:opacity-60"
              >
                {nextPuzzleLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    Next Puzzle
                    <ChevronRight className="h-4 w-4" />
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      }
    >
      {(boardEdge) => (
        <>
          <ChessBoardWrapper
            useViewportSizeFallback={false}
            forcedBoardWidth={boardEdge > 0 ? boardEdge : undefined}
            fixedEdgeNotation={false}
            className={`shrink-0 overflow-hidden ${boardShake ? "puzzle-board-shake" : ""}`}
            options={{
              position: boardFen,
              onPieceDrop: ({ sourceSquare, targetSquare }) => {
                clearPuzzleSelection();
                return onDrop(sourceSquare, targetSquare ?? "");
              },
              boardOrientation: playerColor,
              allowDragging:
                result !== "solved" && replayAtLiveTip && !coarsePointer,
              allowDrawingArrows: false,
              clearArrowsOnPositionChange: false,
              arrows: moveArrows,
              arrowOptions: {
                ...defaultArrowOptions,
                opacity: 0.4,
                activeOpacity: 0.4,
                arrowWidthDenominator: 12,
                arrowLengthReducerDenominator: 2,
              },
              boardStyle: {
                boxShadow:
                  result === "solved"
                    ? innerBoardShadow
                    : `${innerBoardShadow}, ${
                        playerColor === "white"
                          ? "inset 0 -4px 0 0 rgba(255,255,255,0.95), 0 6px 18px -6px rgba(255,255,255,0.5)"
                          : "inset 0 -4px 0 0 rgba(0,0,0,0.85), 0 6px 18px -6px rgba(0,0,0,0.45)"
                      }`,
                transition: "box-shadow 0.2s",
                borderRadius: 0,
                border: "none",
              },
              squareStyles: { ...squareStyles, ...puzzleLegalStyles },
              ...puzzleLegalHandlers,
            }}
          />
          {/* Turn indicator — pulsing corner badge over the board's bottom-left */}
          {result !== "solved" && (
            <div
              className="puzzle-turn-pulse pointer-events-none absolute bottom-1.5 left-1.5 z-20 flex h-5 w-5 items-center justify-center rounded-full ring-2 ring-white dark:ring-zinc-900"
              style={{
                backgroundColor: playerColor === "white" ? "#ffffff" : "#1a1a1a",
                border: playerColor === "white" ? "1px solid #94a3b8" : "1px solid #000000",
              }}
              title={`${playerColor === "white" ? "White" : "Black"} to move`}
              aria-label={`${playerColor === "white" ? "White" : "Black"} to move`}
            />
          )}
        </>
      )}
    </BoardLayoutShell>
  );
}


