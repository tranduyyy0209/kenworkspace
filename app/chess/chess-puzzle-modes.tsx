"use client";

import {
  LIBRARY_PAGE_SIZE,
  LEVEL_COLORS,
  type LibraryPuzzleNav,
  type PuzzleRatingTierKey,
  type PuzzleDefenseModeKey,
  PUZZLE_DEFENSE_MODES,
  findPuzzleDefenseMode,
  PUZZLE_RATING_TIERS,
  DEFAULT_PUZZLE_RATING_TIER,
  findPuzzleRatingTier,
  puzzleRatingTier,
  puzzleRatingToChessCom,
  type PuzzleSort,
  normalizeSort,
  playSound,
  puzzleTagAccentClasses,
} from "./chess-workspace-shared";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import {
  ArrowLeft, Check, ChevronLeft, ChevronRight,
  Crown, Filter, Flag, Lightbulb, Loader2,
  RefreshCw, Star, Trophy, Undo2,
  Volume2, VolumeX, X, FlipVertical2,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { authFetch } from "@/lib/auth-context";
import { broadcastDailyCounterUpdate } from "@/lib/daily-task-counter-broadcast";
import {
  CHESS_PUZZLES_DAILY_COUNTER_KEY,
  CHESS_PUZZLES_DAILY_TASK_KEY,
} from "@/lib/chess/chess-puzzle-daily-constants";
import {
  HINT_MAX_LEVEL,
  buildLevel1Hint,
  type PuzzleHint,
} from "@/lib/puzzleHints";
import { type BuiltInPuzzle } from "@/lib/chess-puzzles-data";
import { useChessMoveAnnouncement } from "@/hooks/use-chess-move-announcement";
import { ChessMoveAnnounceChip } from "@/components/chess-move-announce-chip";
import { useCoarsePointer } from "@/hooks/use-coarse-pointer";
import type { Move } from "chess.js";
import type { Arrow as ChessboardArrow } from "react-chessboard";
import { defaultArrowOptions } from "react-chessboard";
import { ChessBoardWrapper } from "@/components/chess/ChessBoardWrapper";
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
import { Engine } from "@/lib/chess/analysis/engine";
import {
  classifyMoveByEval,
  computeLineVerdict,
  findThreat,
  formatEval,
  materialValueWhiteMinusBlack,
  replayMoves,
  type LinePlayback,
  type LineVerdict,
} from "@/lib/chess/analysis/line-verdict";
import type { Evaluation } from "@/lib/chess/analysis/wintrchess/types/Evaluation";
import { Classification } from "@/lib/chess/analysis/wintrchess/constants/Classification";
import { squareStylesForLastMove } from "@/components/chess/move-highlight-styles";
import { useChessLegalMoves } from "@/hooks/use-chess-legal-moves";
import { useChessI18n } from "@/hooks/use-chess-i18n";
import type { ChessTranslationKey } from "@/lib/chess/chess-i18n";

const PUZZLE_ARROW_USER = "rgba(34, 197, 94, 0.95)";
const PUZZLE_ARROW_OPPONENT = "rgba(100, 116, 139, 0.9)";
const PUZZLE_ARROW_WRONG = "rgba(239, 68, 68, 0.95)";

// ─── Types ────────────────────────────────────────────────────────────────────

import type { LibraryPuzzle, PuzzleLevel } from "@/lib/chess-types";
import type { GamePuzzleAsLibrary } from "@/lib/chess/puzzles-api/game-puzzles-repo";
import type { GameTacticAsLibrary } from "@/lib/chess/tactics/repo";
import { tacticLabel } from "@/lib/chess/tactics/labels";
import { EvaluationBar } from "@/components/chess/analysis/EvaluationBar";
import { summarizeSwing } from "@/lib/chess/game-puzzle-lesson";
import {
  CHESS_PUZZLE_PROGRESS_EVENT,
  removeGamePuzzleFromCache,
} from "@/lib/chess/game-puzzle-nav";
export type { LibraryPuzzle };


// ─── Puzzle Library ───────────────────────────────────────────────────────────

/** Theme catalogue fetched from /api/chess/themes (used for tag colours and
 *  the defense-puzzle count).
 *  Cached at module scope so the second time the user opens the library page
 *  (or remounts the component) we don't re-hit the network. */
type ThemeMeta = { key: string; name: string; description: string; count: number };
type ThemeGroupMeta = { id: string; name: string; themes: ThemeMeta[] };
/** Opening catalogue — only used to show friendly names on cards/pills. */
type OpeningMeta = {
  family: string;
  key: string;
  color: "white" | "black";
  count: number;
  variations: { key: string; name: string; count: number }[];
};
// Per-level caches — counts on each chip should reflect the *active*
// difficulty (Lichess does the same; "Fork (246K)" beginner ≠ 1.2M overall).
/** Game puzzles: a move that differs from the engine's still counts if
 *  Stockfish rates it well enough (same thresholds as Game Analysis).
 *  The key (first) move must be about as good as the engine's; later moves
 *  only have to avoid being a mistake or blunder. */
const ENGINE_DEPTH = 14;
const ENGINE_TIMEOUT_MS = 15_000;
const KEY_MOVE_OK = new Set<Classification>([Classification.BEST, Classification.EXCELLENT]);
const NOT_A_MISTAKE = new Set<Classification>([
  Classification.BEST,
  Classification.EXCELLENT,
  Classification.OKAY,
  Classification.INACCURACY,
]);
const CLASSIFICATION_I18N: Partial<Record<Classification, ChessTranslationKey>> = {
  [Classification.BEST]: "chessClassBest",
  [Classification.EXCELLENT]: "chessClassExcellent",
  [Classification.OKAY]: "chessClassGood",
  [Classification.INACCURACY]: "chessClassInaccuracy",
  [Classification.MISTAKE]: "chessClassMistake",
  [Classification.BLUNDER]: "chessClassBlunder",
};

const HINT_PIECE_KEY: Record<string, ChessTranslationKey> = {
  p: "chessPiecePawn",
  n: "chessPieceKnight",
  b: "chessPieceBishop",
  r: "chessPieceRook",
  q: "chessPieceQueen",
  k: "chessPieceKing",
};

const GAME_HINT_PIECE_KEY = {
  p: "chessPiecePawn",
  n: "chessPieceKnight",
  b: "chessPieceBishop",
  r: "chessPieceRook",
  q: "chessPieceQueen",
} as const satisfies Record<string, ChessTranslationKey>;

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

const LEVEL_I18N_KEYS: Record<PuzzleLevel, ChessTranslationKey> = {
  beginner: "chessBeginner",
  intermediate: "chessIntermediate",
  hard: "chessHard",
  expert: "chessExpert",
};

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
  const { ct, ctf } = useChessI18n();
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
        {ctf("chessPuzzlesShowingRange", {
          start: rangeStart.toLocaleString(),
          end: rangeEnd.toLocaleString(),
          total: formattedTotal,
        })}
      </span>
      <button type="button" disabled={safePage <= 1 || loading} onClick={onPrev} className={btn} aria-label={ct("chessPuzzlesPreviousPage")}>
        <ChevronLeft className="h-4 w-4" />
        <span className="hidden sm:inline">{ct("chessPrev")}</span>
      </button>
      {compact ? (
        <button
          type="button"
          onClick={onRandom}
          disabled={loading || totalPages <= 1}
          className={`${btn} bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/30 dark:hover:bg-emerald-900/40`}
          title={ct("chessPuzzlesJumpRandomPage")}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {ct("chessRandom")}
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
      <button type="button" disabled={nextDisabled} onClick={onNext} className={btn} aria-label={ct("chessPuzzlesNextPage")}>
        <span className="hidden sm:inline">{ct("chessNext")}</span>
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}

type PuzzleProgressFilter = "all" | "unsolved" | "solved";

/** Approximate chess.com rapid Elo range for a tier, e.g. "1500–1700". */
function tierEloRange(t: { min: number; max?: number }): string {
  const lo = puzzleRatingToChessCom(t.min);
  return t.max != null ? `${lo}–${puzzleRatingToChessCom(t.max + 1)}` : `${lo}+`;
}


export function PuzzleLibrary({ onBack, onSolve }: { onBack: () => void; onSolve: (p: LibraryPuzzle, nav: LibraryPuzzleNav) => void }) {
  const { ct, ctf } = useChessI18n();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // Only the Expert bucket (puzzle rating 1900+) is offered; easier ones
  // were too easy to train calculation.
  const levels: PuzzleLevel[]  = ["expert"];

  // ── URL state initialisation ─────────────────────────────────────────────
  // Read filter state from URL on first mount so deep-links work
  // (`/chess/puzzles?level=expert&themes=fork,middlegame`). After mount this
  // becomes one-way — state changes write to the URL, URL changes don't
  // pull back into state. Two-way binding adds feedback risk; for a personal
  // app the deep-link in / state out direction is what matters.
  const initialLevel = (() => {
    const raw = searchParams?.get("level");
    return raw && (levels as readonly string[]).includes(raw) ? (raw as PuzzleLevel) : "expert";
  })();
  const csv = (s: string | null | undefined) =>
    (s ?? "").split(",").map((p) => p.trim()).filter(Boolean);

  const [activeLevel] = useState<PuzzleLevel>(initialLevel);
  // Rating window inside the Expert bucket (Lichess puzzle rating).
  const [tierKey, setTierKey] = useState<PuzzleRatingTierKey>(
    () => findPuzzleRatingTier(searchParams?.get("tier"))?.key ?? DEFAULT_PUZZLE_RATING_TIER,
  );
  const tier = findPuzzleRatingTier(tierKey) ?? PUZZLE_RATING_TIERS[0];
  const [defenseKey, setDefenseKey] = useState<PuzzleDefenseModeKey>(
    () => findPuzzleDefenseMode(searchParams?.get("defense"))?.key ?? "all",
  );
  const defenseThemes = useMemo<string[]>(
    () => [...(findPuzzleDefenseMode(defenseKey)?.themes ?? [])],
    [defenseKey],
  );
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

  // Reload theme + opening metadata whenever the active difficulty changes,
  // so the defense count reflects the selected level.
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
    if (activeLevel !== "expert") params.set("level", activeLevel);
    if (tierKey !== DEFAULT_PUZZLE_RATING_TIER) params.set("tier", tierKey);
    if (defenseKey !== "all") params.set("defense", defenseKey);
    if (selectedThemes.length) params.set("themes", selectedThemes.join(","));
    if (selectedOpenings.length) params.set("openings", selectedOpenings.join(","));
    if (sort !== "popular") params.set("sort", sort);
    if (page !== 1) params.set("page", String(page));
    const qs = params.toString();
    router.replace(`${pathname}${qs ? `?${qs}` : ""}`, { scroll: false });
  }, [activeLevel, tierKey, defenseKey, selectedThemes, selectedOpenings, sort, page, pathname, router]);

  const load = useCallback(
    async (
      lvl: PuzzleLevel,
      ratingMin: number | undefined,
      ratingMax: number | undefined,
      anyThemes: string[],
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
        if (ratingMin != null) params.set("ratingMin", String(ratingMin));
        if (ratingMax != null) params.set("ratingMax", String(ratingMax));
        if (anyThemes.length) params.set("anyThemes", anyThemes.join(","));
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
          setLoadError(data.error ?? ct("chessPuzzlesLoadError"));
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
          setLoadError(ct("chessPuzzlesLoadErrorConnection"));
          setTotal(0);
        }
      } finally {
        if (!ctrl.signal.aborted && epoch === fetchEpochRef.current) setLoading(false);
      }
    },
    [ct],
  );
  // Stringified arrays for stable equality comparisons in filterRef.
  const themesKey = selectedThemes.slice().sort().join(",");
  const openingsKey = selectedOpenings.slice().sort().join(",");
  const filterRef = useRef<{
    activeLevel: PuzzleLevel;
    tierKey: string;
    defenseKey: string;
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
      prev.tierKey !== tierKey ||
      prev.defenseKey !== defenseKey ||
      prev.themesKey !== themesKey ||
      prev.openingsKey !== openingsKey ||
      prev.sort !== sort ||
      prev.progressFilter !== progressFilter;

    if (filtersChanged && page !== 1) {
      setPage(1);
      return;
    }

    filterRef.current = { activeLevel, tierKey, defenseKey, themesKey, openingsKey, sort, progressFilter };
    void load(activeLevel, tier.min, tier.max, defenseThemes, selectedThemes, selectedOpenings, sort, page, progressFilter);
  }, [activeLevel, tierKey, tier.min, tier.max, defenseKey, defenseThemes, selectedThemes, selectedOpenings, themesKey, openingsKey, sort, progressFilter, page, load]);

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
    tier,
    defenseThemes,
    selectedThemes,
    selectedOpenings,
    sort,
    page,
    progressFilter,
  });
  filterStateRef.current = {
    activeLevel,
    tier,
    defenseThemes,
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
        s.tier.min,
        s.tier.max,
        s.defenseThemes,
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
          aria-label={ct("chessBack")}
          className="text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          {ct("chessPuzzlesTitle")}
        </h1>
        <span className="font-mono text-[11px] text-zinc-400">
          ({ctf("chessTierLevel", { n: tier.level })} · {ct(tier.nameKey)})
        </span>
        <Link
          href="/chess/stats"
          className="ml-auto inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          <Trophy className="h-3.5 w-3.5" />
          {ct("chessStats")}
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
              {ct("chessFilters")}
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
                  {ct("chessClearAll")}
                </button>
              )}
              <button
                type="button"
                onClick={() => setFiltersDrawerOpen(false)}
                className="text-zinc-400 lg:hidden"
                aria-label={ct("chessClose")}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Difficulty — puzzle-rating tiers inside the Expert bucket,
               labelled as an approximate chess.com rapid Elo. */}
          <div className="border-t border-zinc-100 py-2 first:border-t-0 dark:border-zinc-800">
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
              {ct("chessDifficulty")}
            </p>
            <div className="flex flex-col gap-0.5">
              {PUZZLE_RATING_TIERS.map((t) => {
                const active = tierKey === t.key;
                return (
                  <label
                    key={t.key}
                    className={`flex cursor-pointer items-center justify-between gap-2 rounded-md px-1.5 py-1.5 text-xs ${
                      active
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                        : "text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <input
                        type="radio"
                        name="difficulty"
                        checked={active}
                        onChange={() => {
                          setTierKey(t.key);
                          setPage(1);
                        }}
                        className="h-3.5 w-3.5 shrink-0 border-zinc-300 text-emerald-600 focus:ring-1 focus:ring-emerald-500"
                      />
                      <span className={active ? "font-semibold" : ""}>
                        {ctf("chessTierLevel", { n: t.level })} · {ct(t.nameKey)}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[10px] opacity-60">
                      {tierEloRange(t)}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Defense modes — Lichess defensive themes, OR-matched via
               `anyThemes` (see PUZZLE_DEFENSE_MODES). */}
          <div className="border-t border-zinc-100 py-2 dark:border-zinc-800">
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
              {ct("chessDefenseSection")}
            </p>
            <div className="flex flex-col gap-0.5">
              {PUZZLE_DEFENSE_MODES.map((m) => {
                const active = defenseKey === m.key;
                return (
                  <label
                    key={m.key}
                    className={`flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1.5 text-xs ${
                      active
                        ? "bg-emerald-50 font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                        : "text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    }`}
                  >
                    <input
                      type="radio"
                      name="defense"
                      checked={active}
                      onChange={() => {
                        setDefenseKey(m.key);
                        setPage(1);
                      }}
                      className="h-3.5 w-3.5 shrink-0 border-zinc-300 text-emerald-600 focus:ring-1 focus:ring-emerald-500"
                    />
                    <span>{ct(m.nameKey)}</span>
                  </label>
                );
              })}
            </div>
          </div>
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
                {ct("chessFilters")}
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
                    {pf === "all" ? ct("chessAll") : pf === "unsolved" ? ct("chessUnsolved") : ct("chessSolved")}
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
                <option value="popular">{ct("chessPuzzlesSortPopular")}</option>
                <option value="random">{ct("chessPuzzlesSortRandom")}</option>
                <option value="hardest">{ct("chessPuzzlesSortHardest")}</option>
                <option value="easiest">{ct("chessPuzzlesSortEasiest")}</option>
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
              {ctf("chessPuzzlesSolvedCount", {
                solved: solvedCount.toLocaleString(),
                total: levelGrandTotal.toLocaleString(),
              })}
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
        <p className="px-4 pb-2 pt-2 text-xs text-zinc-500 dark:text-zinc-400">{ct("chessLoading")}</p>
      ) : total === 0 ? (
        <p className="px-4 pb-2 pt-2 text-xs text-zinc-500 dark:text-zinc-400">{ct("chessPuzzlesNoMatch")}</p>
      ) : null}

      {loadError && (
        <div className="mx-4 flex flex-col items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-center dark:border-red-900/40 dark:bg-red-950/30">
          <p className="text-sm font-medium text-red-800 dark:text-red-200">{loadError}</p>
          <button
            type="button"
            onClick={() => {
              setPage(1);
              void load(activeLevel, tier.min, tier.max, defenseThemes, selectedThemes, selectedOpenings, sort, 1, progressFilter);
            }}
            className="rounded-xl bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
          >
            {ct("chessRetry")}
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
                  ratingMin: tier.min,
                  ratingMax: tier.max,
                  anyThemes: defenseThemes,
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
                  {puzzleRatingToChessCom(p.rating)}
                </span>
                {isSolved ? (
                  <span
                    className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-white shadow-sm ring-2 ring-white dark:ring-zinc-900"
                    aria-label={ct("chessSolved")}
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
                  {(() => {
                    const t = puzzleRatingTier(p.rating);
                    return t ? ct(t.nameKey) : ct(LEVEL_I18N_KEYS[p.level]);
                  })()}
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
  return !("title" in puzzle) && (puzzle.id.startsWith("gp_") || puzzle.id.startsWith("gt_"));
}

export function PuzzleSolve({ puzzle, onBack, onNextPuzzle }: {
  puzzle: LibraryPuzzle | BuiltInPuzzle;
  onBack: () => void;
  onNextPuzzle?: () => void | Promise<void>;
}) {
  const { ct, ctf, locale } = useChessI18n();
  const [nextPuzzleLoading, setNextPuzzleLoading] = useState(false);
  const isLibrary = !("title" in puzzle);
  const isGame = isLibrary && isGamePuzzle(puzzle as LibraryPuzzle);
  const gamePuzzle = isGame ? (puzzle as GamePuzzleAsLibrary) : null;
  /** Tactics from my games (`gt_`): a blow for either side, not a mistake. */
  const tactic = gamePuzzle?.kind === "tactic" ? (gamePuzzle as GameTacticAsLibrary) : null;
  const setupMoveRaw = isLibrary ? (puzzle as LibraryPuzzle).moves[0] : null;
  const setupMove =
    typeof setupMoveRaw === "string" && setupMoveRaw.trim().length >= 4
      ? setupMoveRaw.trim()
      : null;
  // Game puzzles: after an accepted non-engine move the rest of the line is
  // the engine's answer to it, so the solution is rewritten from there.
  const [lineOverride, setLineOverride] = useState<string[] | null>(null);
  const solMoves  = lineOverride ?? (isLibrary
    ? (puzzle as LibraryPuzzle).moves.slice(1)
    : (puzzle as BuiltInPuzzle).solutionMoves);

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
  // Highest hint level used on any move (hints reset when the move changes).
  const hintsUsedRef = useRef(0);
  // Punish puzzles start with the opponent's mistake highlighted.
  const punishPrev: [string, string] | null =
    isGame &&
    ((puzzle as GamePuzzleAsLibrary).kind === "punish" || (puzzle as GamePuzzleAsLibrary).kind === "tactic") &&
    (puzzle as GamePuzzleAsLibrary).prevUci
      ? [
          (puzzle as GamePuzzleAsLibrary).prevUci!.slice(0, 2),
          (puzzle as GamePuzzleAsLibrary).prevUci!.slice(2, 4),
        ]
      : null;
  // Game puzzles open like Lichess: the position before the opponent's
  // last move, then that move is played in (context for what just happened).
  const introPrev =
    isGame && (puzzle as GamePuzzleAsLibrary).prevFen && (puzzle as GamePuzzleAsLibrary).prevUci
      ? {
          fen: (puzzle as GamePuzzleAsLibrary).prevFen!,
          uci: (puzzle as GamePuzzleAsLibrary).prevUci!,
        }
      : null;
  const [introFen, setIntroFen]           = useState<string | null>(introPrev?.fen ?? null);
  const [introRun, setIntroRun]           = useState(0);
  const [lastMove, setLastMove]           = useState<[string, string] | null>(introPrev ? null : punishPrev);
  const [wrongSquares, setWrongSquares]   = useState<[string, string] | null>(null);
  const [wrongExpl, setWrongExpl]         = useState("");
  const [wrongAiHint, setWrongAiHint]     = useState("");
  const [loadingWrong, setLoadingWrong]   = useState(false);
  /** null = board follows live play; number = replay `playFens` index for ← / →. */
  const [replayCursor, setReplayCursor]   = useState<number | null>(null);
  const [muted, setMuted]                 = useState(false);
  const mutedRef = useRef(muted);
  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);
  const [moveArrows, setMoveArrows]       = useState<ChessboardArrow[]>([]);
  // Game puzzles: "where does this move lead?" — a move plus the engine's
  // best continuation, judged by rules (mate / material / eval) from the
  // player's side. Used for the move played in the game and for wrong tries.
  type ConseqData = {
    line: LinePlayback;
    /** Why the line ends well/badly: mate, material, a concrete threat, or position. */
    verdict: string;
    /** "Eval for you: −0.3 → −1.7". */
    evalChange: string;
    /** What each move does: takes, checks, threatens. */
    notes: string[];
    userCp: number;
    /** Engine eval after the first move (White's POV) and its best line from there. */
    evaluation: Evaluation | null;
    pv: string[];
  };
  const [consequence, setConsequence] = useState<ConseqData | "loading" | "error" | null>(null);
  const [tryLine, setTryLine] = useState<ConseqData | "loading" | null>(null);
  const tryGenRef = useRef(0);
  // Which line the board is showing; null = solving the puzzle.
  const [viewSrc, setViewSrc] = useState<"played" | "tried" | "answer" | null>(null);
  // Engine's answer + where it leads, shown once the puzzle is over.
  const [answer, setAnswer] = useState<ConseqData | null>(null);
  const [conseqStep, setConseqStep] = useState(0);
  // A non-engine move Stockfish accepted: its rating + the engine's pick.
  const [altAccepted, setAltAccepted] = useState<{ cls: Classification; best: string } | null>(null);
  const [lastMoveSide, setLastMoveSide]   = useState<"user" | "opponent" | null>(
    punishPrev ? "opponent" : null,
  );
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
  // Manual flip (view only): the board turns, the puzzle side stays the same.
  const [flipped, setFlipped] = useState(false);
  const boardOrientation: "white" | "black" = flipped
    ? (playerColor === "white" ? "black" : "white")
    : playerColor;

  const maxReplayIdx = result === "solved" ? playFens.length - 1 : moveIdx;
  const replayAtLiveTip = replayCursor === null || replayCursor === moveIdx;
  const boardFen =
    introFen ?? (replayCursor !== null ? (playFens[replayCursor] ?? fen) : fen);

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

  // Play the opponent's last move in from the position before it.
  useEffect(() => {
    if (!introPrev) return;
    const { fen: before, uci } = introPrev;
    setIntroFen(before);
    setLastMove(null);
    const timer = setTimeout(() => {
      setIntroFen(null);
      setLastMove([uci.slice(0, 2), uci.slice(2, 4)]);
      setLastMoveSide("opponent");
      setMoveArrows([{ startSquare: uci.slice(0, 2), endSquare: uci.slice(2, 4), color: PUZZLE_ARROW_OPPONENT }]);
      scheduleMoveArrowClear();
      try {
        const probe = new Chess(before);
        const m = probe.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] ?? "q" });
        const mu = mutedRef.current;
        if (probe.isCheck()) playSound("check", mu);
        else if (m?.flags.includes("c")) playSound("capture", mu);
        else playSound("move", mu);
      } catch {
        // context only
      }
    }, 700);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [puzzle.id, introRun]);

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
     
  }, [setupMove]);

  // Fetch wrong-move explanation from AI (non-blocking)
  async function fetchWrongExplanation(currentFen: string, wrongMove: string, attempt: number) {
    const requestId = ++wrongExplGenRef.current;
    setLoadingWrong(true);
    setWrongExpl("");
    setWrongAiHint("");
    try {
      const res = await authFetch("/api/chess/puzzles/explain", {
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
  }, [isLibrary, libraryPuzzleId, libraryThemesKey]);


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
            hintsUsed: Math.max(hintLevel, hintsUsedRef.current),
            durationMs,
          }),
        },
      );
      if (!res.ok) return;
      // Completed game puzzles are deleted server-side; forget the cached copy.
      if (isGame) removeGamePuzzleFromCache(p.id);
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

  const userSign = playerColor === "white" ? 1 : -1;

  // One Stockfish worker per puzzle screen, used one position at a time, with
  // results cached by position — so re-checking or re-opening a line is free.
  type PositionEval = { evaluation: Evaluation; moves: { uci: string; san: string }[] };
  const engineRef = useRef<Engine | null>(null);
  const engineQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const evalCacheRef = useRef(new Map<string, Promise<PositionEval | null>>());
  const engineKillRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    // Deferred so React StrictMode's mount/unmount/mount does not kill a
    // worker that is mid-evaluation.
    if (engineKillRef.current) clearTimeout(engineKillRef.current);
    return () => {
      engineKillRef.current = setTimeout(() => {
        engineRef.current?.terminate();
        engineRef.current = null;
      }, 1000);
    };
  }, []);

  function analysePosition(fen: string): Promise<PositionEval | null> {
    const key = fen.split(" ").slice(0, 4).join(" ");
    const cached = evalCacheRef.current.get(key);
    if (cached) return cached;
    const run = engineQueueRef.current.then(async () => {
      if (!engineRef.current) engineRef.current = new Engine();
      const engine = engineRef.current;
      engine.setPosition(fen);
      let timer: ReturnType<typeof setTimeout> | null = null;
      const timeout = new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), ENGINE_TIMEOUT_MS);
      });
      const lines = await Promise.race([engine.evaluate({ depth: ENGINE_DEPTH }), timeout]);
      if (timer) clearTimeout(timer);
      if (!lines) {
        // Worker stuck: drop it so the next request starts a fresh one.
        engine.terminate();
        if (engineRef.current === engine) engineRef.current = null;
        throw new Error("engine_timeout");
      }
      const top = lines
        .filter((l) => l.index === 1 && l.moves.length > 0)
        .sort((x, y) => y.depth - x.depth)[0];
      return top ? { evaluation: top.evaluation, moves: top.moves } : null;
    });
    engineQueueRef.current = run.catch(() => null);
    evalCacheRef.current.set(key, run);
    run.catch(() => evalCacheRef.current.delete(key));
    return run;
  }
  const checkingMove = tryLine === "loading";
  const viewData =
    viewSrc === "played" && consequence && typeof consequence === "object"
      ? consequence
      : viewSrc === "tried" && tryLine && typeof tryLine === "object"
        ? tryLine
        : viewSrc === "answer" && answer
          ? answer
          : null;
  const viewing = viewData !== null;
  const conseqLine = viewData?.line ?? null;
  const viewMove =
    conseqLine && conseqLine.ucis[conseqStep]
      ? { from: conseqLine.ucis[conseqStep]!.slice(0, 2), to: conseqLine.ucis[conseqStep]!.slice(2, 4) }
      : null;
  const viewMaterial = conseqLine
    ? (materialValueWhiteMinusBlack(conseqLine.fens[conseqStep] ?? puzzle.fen) -
        materialValueWhiteMinusBlack(puzzle.fen)) * userSign
    : 0;

  async function goNextPuzzle() {
    if (nextPuzzleLoading) return;
    if (!onNextPuzzle) {
      onBack();
      return;
    }
    setNextPuzzleLoading(true);
    try {
      await onNextPuzzle();
    } finally {
      setNextPuzzleLoading(false);
    }
  }

  // Keyboard: ← / → step through the open line (Esc closes it); otherwise
  // they step through the puzzle's move replay. Once solved, Enter (or →
  // at the end of the replay) opens the next puzzle; R restarts.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (viewData) {
        const last = viewData.line.fens.length - 1;
        if (e.key === "ArrowLeft") setConseqStep((i) => Math.max(0, i - 1));
        else if (e.key === "ArrowRight") setConseqStep((i) => Math.min(last, i + 1));
        else if (e.key === "Escape") setViewSrc(null);
        else return;
        e.preventDefault();
        return;
      }
      if (e.key === "ArrowLeft") goReplayPrev();
      else if (e.key === "ArrowRight") {
        if (result === "solved" && !canReplayNext) void goNextPuzzle();
        else goReplayNext();
      } else if (e.key === "Enter" && result === "solved") {
        if (t?.tagName === "BUTTON" || t?.tagName === "A") return; // the focused control handles Enter
        void goNextPuzzle();
      }
      else if ((e.key === "r" || e.key === "R") && !e.shiftKey) handleReset();
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ── Legal move indicators + click-to-move ─────────────────────────────────
  const { legalMoveStyles: puzzleLegalStyles, handlers: puzzleLegalHandlers, clearSelection: clearPuzzleSelection } = useChessLegalMoves(
    chessRef,
    onDrop,
    result !== "solved" && replayAtLiveTip && !checkingMove && !viewing,
  );

  function onDrop(sourceSquare: string, targetSquare: string): boolean {
    if (sourceSquare === targetSquare) return false;
    if (result === "solved" || checkingMove || viewing || introFen) return false;
    const expectedUci = solMoves[moveIdx];
    if (!expectedUci) return false;

    const actualUci = `${sourceSquare}${targetSquare}`;
    const match = actualUci === expectedUci || actualUci === expectedUci.slice(0, 4);

    if (!match) {
      if (isGame) {
        // Not the engine's move — ask Stockfish whether it is still fine.
        const tried = new Chess(fenBeforeDropRef.current).moves({ verbose: true }).find(
          (m) => m.from === sourceSquare && m.to === targetSquare,
        );
        if (!tried) return false;
        clearWrongArrowTimer();
        checkGameMove(fenBeforeDropRef.current, `${tried.from}${tried.to}${tried.promotion ?? ""}`, moveIdx);
        return false;
      }
      const newAttempts = showWrongMove(sourceSquare, targetSquare);
      setHintLevel((lvl) => Math.max(lvl, 1));
      fetchWrongExplanation(fenBeforeDropRef.current, actualUci, newAttempts);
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
    applyPlayerMove(move, moveIdx, solMoves);
    return true;
  }

  /** Wrong-move feedback on the board; returns the new attempt count. */
  function showWrongMove(sourceSquare: string, targetSquare: string): number {
    if (isLibrary) libraryWrongAttemptsRef.current += 1;
    const newAttempts = wrongAttempts + 1;
    setWrongAttempts(newAttempts);
    clearWrongArrowTimer();
    clearShakeTimer();
    setMoveArrows([
      { startSquare: sourceSquare, endSquare: targetSquare, color: PUZZLE_ARROW_WRONG },
    ]);
    setBoardShake(true);
    playSound("wrong", mutedRef.current);
    wrongArrowClearRef.current = setTimeout(() => {
      setMoveArrows([]);
      wrongArrowClearRef.current = null;
    }, 1000);
    shakeClearRef.current = setTimeout(() => {
      setBoardShake(false);
      shakeClearRef.current = null;
    }, 500);
    setResult("wrong");
    setWrongSquares([sourceSquare, targetSquare]);
    return newAttempts;
  }

  /** A correct player move (already made on chess.js): feedback, then the
   *  opponent's reply from `line`, or solved when the line ends. */
  function applyPlayerMove(
    move: NonNullable<ReturnType<Chess["move"]>>,
    idx: number,
    line: string[],
    silent = false,
  ) {
    const ch = chessRef.current;
    // Hints were for this move; the next move starts with none shown.
    hintsUsedRef.current = Math.max(hintsUsedRef.current, hintLevel);
    setHintLevel(0);
    setMoveArrows([{ startSquare: move.from, endSquare: move.to, color: PUZZLE_ARROW_USER }]);
    scheduleMoveArrowClear();
    setLastMoveSide("user");
    announceMove(move, ch);
    if (!silent) {
      if (ch.isCheck()) playSound("check", mutedRef.current);
      else if (move.flags.includes("c")) playSound("capture", mutedRef.current);
      else playSound("move", mutedRef.current);
    }

    setFen(ch.fen());
    fenBeforeDropRef.current = ch.fen();
    setLastMove([move.from, move.to]);
    setWrongSquares(null);
    setWrongExpl("");
    setWrongAiHint("");
    setResult("idle");

    const nextIdx = idx + 1;
    setMoveIdx(nextIdx);
    if (nextIdx >= line.length) {
      markPuzzleSolved();
      return;
    }
    const opponentMove = line[nextIdx];
    if (!opponentMove) return;
    setTimeout(() => {
      const from = opponentMove.slice(0, 2);
      const to   = opponentMove.slice(2, 4);
      const m    = chessRef.current.move({ from, to, promotion: opponentMove[4] ?? "q" });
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
      if (afterOpp >= line.length) markPuzzleSolved();
    }, 400);
  }

  /** Wrong drops never apply to chess.js — sync FEN and clear feedback for another attempt. */
  function handleTryAgain() {
    wrongExplGenRef.current++;
    tryGenRef.current++;
    setTryLine(null);
    setViewSrc(null);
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
    tryGenRef.current++;
    setTryLine(null);
    setViewSrc(null);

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
    tryGenRef.current++;
    setTryLine(null);
    setViewSrc(null);
    setAltAccepted(null);
    setLineOverride(null);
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
    setLastMove(introPrev ? null : punishPrev);
    setLastMoveSide(punishPrev || introPrev ? "opponent" : null);
    if (introPrev) setIntroRun((n) => n + 1);
    setWrongSquares(null);
    setWrongExpl("");
    setWrongAiHint("");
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
      ? ctf("chessSolveMoveTitle", { n: gamePuzzle.fullmove })
      : `Puzzle #${(puzzle as LibraryPuzzle).id}`;

  // The move played in the real game (SAN) and its arrow, for game puzzles.
  const playedMove = useMemo(() => {
    const uci = gamePuzzle?.playedUci;
    if (!uci || uci.length < 4) return null;
    try {
      const m = new Chess(puzzle.fen).move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci[4] ?? "q",
      });
      return m ? { san: m.san, from: uci.slice(0, 2), to: uci.slice(2, 4) } : null;
    } catch {
      return null;
    }
  }, [gamePuzzle?.playedUci, puzzle.fen]);

  /** Verdict in the player's terms ("you lose a knight", "you are worse (−1.6)"). */
  function verdictForUser(v: LineVerdict, ev: Evaluation | null | undefined): string {
    const me = playerColor === "white" ? "w" : "b";
    const evText = ev ? formatEval({ ...ev, value: ev.value * userSign }) ?? "0.0" : "";
    switch (v.kind) {
      case "mate":
        return v.winner === me ? ct("chessConseqYouMate") : ct("chessConseqYouGetMated");
      case "material":
        return ctf(v.winner === me ? "chessConseqYouWinPiece" : "chessConseqYouLosePiece", { piece: ct(v.pieceKey) });
      case "decisive":
        return ctf(v.winner === me ? "chessConseqYouWinning" : "chessConseqYouLosing", { eval: evText });
      case "edge":
        return ctf(v.winner === me ? "chessConseqYouBetter" : "chessConseqYouWorse", { eval: evText });
      case "equal":
        return ctf("chessConseqEqual", { eval: evText });
      default:
        return ct("chessReviewResultUnknown");
    }
  }

  function pieceName(letter: string): string {
    return ct(HINT_PIECE_KEY[letter.toLowerCase()] ?? "chessHintPieceGeneric");
  }

  function threatText(fen: string, mine: boolean): string | null {
    const t = findThreat(fen);
    if (!t) return null;
    if (t.kind === "mate") {
      return ctf(mine ? "chessNoteYouThreatMate" : "chessNoteTheyThreatMate", { move: t.san });
    }
    return ctf(mine ? "chessNoteYouThreatPiece" : "chessNoteTheyThreatPiece", {
      piece: pieceName(t.piece),
      square: t.square,
      move: t.san,
    });
  }

  /** What one move of a line does, in words: takes, checks, threatens. */
  function stepNote(prevFen: string, uci: string, fenAfter: string, mine: boolean): string {
    const parts: string[] = [];
    let m: ReturnType<Chess["move"]> | null = null;
    try {
      m = new Chess(prevFen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] ?? "q" });
    } catch { /* ignore */ }
    if (m?.captured) {
      parts.push(ctf(mine ? "chessNoteYouTake" : "chessNoteTheyTake", { piece: pieceName(m.captured), square: m.to }));
    }
    if (m?.san.includes("#")) parts.push(ct("chessNoteMate"));
    else if (m?.san.includes("+")) parts.push(ct("chessNoteCheck"));
    const threat = threatText(fenAfter, mine);
    if (threat) parts.push(threat);
    return parts.join(" · ");
  }

  /** The main reason a line ends the way it does, from the player's side:
   *  checkmate → material → the first concrete threat → how the position moved. */
  function lineReason(
    startFen: string,
    line: LinePlayback,
    ev: Evaluation | null | undefined,
    beforeEval: Evaluation | null,
  ): string {
    const v = computeLineVerdict(startFen, line.fens[line.fens.length - 1]!, ev);
    if (v.kind === "mate" || v.kind === "material") return verdictForUser(v, ev);
    if (ev?.type === "mate") return verdictForUser({ kind: "mate", winner: ev.value > 0 ? "w" : "b" }, ev);
    const toCp = (e: Evaluation | null | undefined) =>
      !e ? null : e.type === "mate" ? (e.value >= 0 ? 10_000 : -10_000) : e.value;
    const b = toCp(beforeEval);
    const a = toCp(ev);
    const delta = a == null || b == null ? 0 : (a - b) * userSign;
    // A line that hurts you is explained by the opponent's threats first;
    // a good line by yours.
    const order = delta < 0 ? [false, true] : [true, false];
    for (const wantMine of order) {
      for (let i = 0; i < line.fens.length; i++) {
        if ((i % 2 === 0) !== wantMine) continue;
        const t = threatText(line.fens[i]!, wantMine);
        if (t) return ctf("chessConseqAfterMove", { move: line.sans[i]!, what: t });
      }
    }
    if (a == null || b == null) return verdictForUser(v, ev);
    if (delta <= -100) return ct("chessConseqPositionWorse");
    if (delta >= 100) return ct("chessConseqPositionBetter");
    return ct("chessConseqPositionSame");
  }

  /** Play `uci` from `startFen`, let Stockfish answer, and judge where it ends.
   *  The line runs ~6 plies but never stops mid-exchange or right after a check. */
  async function computeConsequence(startFen: string, uci: string): Promise<ConseqData | null> {
    const after = new Chess(startFen);
    const first = after.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] ?? "q" });
    if (!first) return null;
    // Game over after the move: the engine has nothing to search, so score
    // it directly (mate for the mover, or a draw).
    const res: PositionEval | null = after.isCheckmate()
      ? { evaluation: { type: "mate", value: first.color === "w" ? 1 : -1 }, moves: [] }
      : after.isGameOver()
        ? { evaluation: { type: "centipawn", value: 0 }, moves: [] }
        : await analysePosition(after.fen());
    const full = replayMoves(
      startFen,
      [{ san: first.san, uci }, ...(res?.moves ?? [])],
      12,
    );
    if (full.fens.length === 0) return null;
    let cut = Math.min(full.fens.length, 6);
    while (
      cut < full.fens.length &&
      (full.sans[cut]!.includes("x") || /[+#]$/.test(full.sans[cut - 1]!))
    ) cut++;
    const line = {
      fens: full.fens.slice(0, cut),
      sans: full.sans.slice(0, cut),
      ucis: full.ucis.slice(0, cut),
    };
    const ev = res?.evaluation;
    const beforeEval = await analysePosition(startFen).then((r) => r?.evaluation ?? null).catch(() => null);
    const notes = line.ucis.map((u, i) =>
      stepNote(i === 0 ? startFen : line.fens[i - 1]!, u, line.fens[i]!, i % 2 === 0),
    );
    const verdict = lineReason(startFen, line, ev, beforeEval);
    const fmt = (e: Evaluation | null | undefined) =>
      e ? formatEval({ ...e, value: e.value * userSign }) ?? "0.0" : "?";
    const evalChange = ctf("chessConseqEvalChange", { before: fmt(beforeEval), after: fmt(ev) });
    const whiteCp = !ev ? 0 : ev.type === "mate" ? (ev.value >= 0 ? 10_000 : -10_000) : ev.value;
    return {
      line,
      verdict,
      evalChange,
      notes,
      userCp: whiteCp * userSign,
      evaluation: ev ?? null,
      pv: (res?.moves ?? []).map((mv) => mv.uci),
    };
  }

  // The game move's consequence is computed in the background as soon as
  // the puzzle opens, so "See where it leads" is instant.
  useEffect(() => {
    if (!isGame || !playedMove || tactic?.found) return;
    let cancelled = false;
    setConsequence("loading");
    computeConsequence(puzzle.fen, gamePuzzle!.playedUci!)
      .then((d) => { if (!cancelled) setConsequence(d ?? "error"); })
      .catch(() => { if (!cancelled) setConsequence("error"); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isGame, playedMove, puzzle.fen]);

  // Pre-compute the position the player is about to move in, so checking a
  // non-engine move only needs the position after it.
  useEffect(() => {
    if (!isGame || result === "solved") return;
    if (fen.split(" ")[1] !== (playerColor === "white" ? "w" : "b")) return;
    void analysePosition(fen).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isGame, fen, result]);

  // When the puzzle ends (solved or given up): the engine's answer and
  // where it leads, rule-based — same wording as the mistake card.
  useEffect(() => {
    if (!isGame || result !== "solved" || answer) return;
    const bestUci = (puzzle as LibraryPuzzle).moves[1];
    if (!bestUci) return;
    let cancelled = false;
    computeConsequence(puzzle.fen, bestUci)
      .then((d) => { if (!cancelled && d) setAnswer(d); })
      .catch(() => undefined);
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isGame, result]);

  // Win-chance bar (game puzzles): follows the position on the board —
  // live play, replay, or a line being stepped through.
  const shownFen = viewing ? conseqLine!.fens[conseqStep]! : boardFen;
  const [barEval, setBarEval] = useState<Evaluation | null>(null);
  useEffect(() => {
    if (!isGame) return;
    const pos = new Chess(shownFen);
    if (pos.isCheckmate()) {
      // Side to move is mated: show it as a won/lost bar.
      setBarEval({ type: "mate", value: pos.turn() === "w" ? -1 : 1 });
      return;
    }
    if (pos.isDraw() || pos.isStalemate()) {
      setBarEval({ type: "centipawn", value: 0 });
      return;
    }
    let cancelled = false;
    // Short delay so arrowing quickly through a line does not queue a
    // search for every position in between.
    const t = setTimeout(() => {
      analysePosition(shownFen)
        .then((r) => { if (!cancelled && r) setBarEval(r.evaluation); })
        .catch(() => undefined);
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isGame, shownFen]);
  const whiteWinPct = (() => {
    if (!barEval) return null;
    if (barEval.type === "mate") return barEval.value > 0 ? 100 : barEval.value < 0 ? 0 : 50;
    const cp = Math.max(-1500, Math.min(1500, barEval.value));
    return Math.round(100 / (1 + Math.exp(-0.0035 * cp)));
  })();

  async function engineBest(fen: string): Promise<Evaluation | null> {
    return (await analysePosition(fen))?.evaluation ?? null;
  }

  /** Game puzzle, move differs from the engine's: let Stockfish rate it.
   *  Good enough → it is played and the line continues from it; otherwise
   *  it is wrong and the panel shows where it leads. */
  function checkGameMove(startFen: string, uci: string, idx: number) {
    const gen = ++tryGenRef.current;
    setTryLine("loading");
    setAltAccepted(null);
    // Show the move on the board right away (chess.js is untouched until
    // Stockfish accepts it); it is taken back if it is rejected.
    let pending: ReturnType<Chess["move"]> | null = null;
    try {
      const preview = new Chess(startFen);
      pending = preview.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] ?? "q" });
      if (pending) {
        setFen(preview.fen());
        setLastMove([pending.from, pending.to]);
        setLastMoveSide("user");
        if (preview.isCheck()) playSound("check", mutedRef.current);
        else if (pending.flags.includes("c")) playSound("capture", mutedRef.current);
        else playSound("move", mutedRef.current);
      }
    } catch { /* illegal: handled below as wrong */ }
    const rejectMove = () => {
      setFen(startFen);
      setLastMove(idx === 0 ? punishPrev : null);
      showWrongMove(uci.slice(0, 2), uci.slice(2, 4));
    };
    void Promise.all([engineBest(startFen), computeConsequence(startFen, uci)])
      .then(([bestEval, d]) => {
        if (gen !== tryGenRef.current) return;
        const cls =
          bestEval && d?.evaluation
            ? classifyMoveByEval(bestEval, d.evaluation, playerColor === "white" ? "w" : "b")
            : null;
        const ok = cls != null && (idx === 0 ? KEY_MOVE_OK : NOT_A_MISTAKE).has(cls);
        if (ok && d) {
          setTryLine(null);
          acceptGameMove(startFen, uci, idx, d.pv, cls!);
          return;
        }
        rejectMove();
        setTryLine(d ?? null);
      })
      .catch(() => {
        if (gen !== tryGenRef.current) return;
        setTryLine(null);
        rejectMove();
      });
  }

  function acceptGameMove(startFen: string, uci: string, idx: number, pvAfter: string[], cls: Classification) {
    const expected = solMoves[idx] ?? "";
    let bestSan = expected;
    try {
      bestSan =
        new Chess(startFen).move({ from: expected.slice(0, 2), to: expected.slice(2, 4), promotion: expected[4] ?? "q" })?.san ??
        expected;
    } catch { /* keep uci */ }
    const ch = chessRef.current;
    const m = ch.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] ?? "q" });
    if (!m) return;
    const line = [...solMoves.slice(0, idx), uci, ...pvAfter].slice(0, solMoves.length);
    setLineOverride(line);
    setAltAccepted({ cls, best: bestSan });
    applyPlayerMove(m, idx, line, true);
  }



  const level   = puzzle.level;
  const themes  = useMemo(
    () => (isLibrary ? (puzzle as LibraryPuzzle).themes : []),
    [isLibrary, puzzle],
  );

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

  function pieceKeyAt(fen: string, square: string): ChessTranslationKey {
    try {
      const piece = new Chess(fen).get(square as never);
      if (piece) return HINT_PIECE_KEY[piece.type];
    } catch { /* fall through */ }
    return "chessHintPieceGeneric";
  }

  /** Hint 2: which piece makes the move. */
  function pieceHint(fen: string, uci: string): PuzzleHint {
    const from = uci.slice(0, 2);
    return { level: 2, text: ctf("chessHintWhichPiece", { piece: ct(pieceKeyAt(fen, from)), square: from }) };
  }

  /** Hint 3: where it goes (file, or rank if it stays on its file). */
  function targetHint(fen: string, uci: string): PuzzleHint {
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const piece = ct(pieceKeyAt(fen, from));
    return {
      level: 3,
      text:
        from[0] !== to[0]
          ? ctf("chessHintToFile", { piece, file: to[0]! })
          : ctf("chessHintToRank", { piece, rank: to[1]! }),
    };
  }

  function swingText(gp: GamePuzzleAsLibrary): string {
    const sum = summarizeSwing(gp.swingCp, gp.evalBeforeCp, gp.evalAfterCp, gp.fen.split(" ")[1] === "b" ? "b" : "w");
    if (sum.kind === "getsMated") return ct("chessSwingGetsMated");
    if (sum.kind === "missedMate") return ct("chessSwingMissedMate");
    if (sum.kind === "decisive") return ct("chessSwingDecisive");
    return ctf("chessSolvePawnsLost", { n: sum.pawns });
  }

  /** Game puzzles have no motif tags; describe what the best move does. */
  function gameLevel1Hint(fen: string, uci: string): PuzzleHint {
    let m: ReturnType<Chess["move"]> | null = null;
    try {
      m = new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] ?? "q" });
    } catch { /* ignore */ }
    const pieceKey: ChessTranslationKey | undefined =
      m?.captured && m.captured !== "k" ? GAME_HINT_PIECE_KEY[m.captured] : undefined;
    const description = !m
      ? ct("chessGameHintForcing")
      : m.san.includes("#")
        ? ct("chessGameHintMate")
        : m.san.includes("+") && pieceKey
          ? ctf("chessGameHintCheckCapture", { piece: ct(pieceKey) })
          : m.san.includes("+")
            ? ct("chessGameHintCheck")
            : pieceKey
              ? ctf("chessGameHintCapture", { piece: ct(pieceKey) })
              : ct("chessGameHintForcing");
    return { level: 1, label: ct("chessGameHintLabel"), description };
  }

  const builtHints = useMemo<PuzzleHint[]>(() => {
    if (!playerSolutionUci) return [];
    return [
      isGame ? gameLevel1Hint(playerSolutionFen, playerSolutionUci) : buildLevel1Hint(themes),
      pieceHint(playerSolutionFen, playerSolutionUci),
      targetHint(playerSolutionFen, playerSolutionUci),
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [themes, playerSolutionFen, playerSolutionUci, isGame, ct, ctf]);
  const visibleHints = builtHints.slice(0, hintLevel);
  const totalPlayerMoves   = Math.max(1, Math.ceil(solMoves.length / 2));
  const currentPlayerMove  = Math.min(Math.floor(moveIdx / 2) + 1, totalPlayerMoves);
  const solMoveCount       = solMoves.length;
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
  }, [replayCursor, puzzle.fen, setupMove, solMoves, chess]);

  const sideToMove = chess.turn();
  const playerColorLabel = playerColor === "white" ? ct("chessWhite") : ct("chessBlack");
  const sideToMoveLabel = sideToMove === "w" ? ct("chessSolveWhiteToMove") : ct("chessSolveBlackToMove");
  const playerTurnLabel = playerColor === "white" ? ct("chessSolveWhiteToMove") : ct("chessSolveBlackToMove");

  const showWrongFeedback =
    result === "wrong" || (wrongExpl && result === "idle");
  const wrongFeedbackPanel = showWrongFeedback ? (
    <FeedbackPanel
      variant="warning"
      icon={<X className="h-3 w-3" />}
      title={ct("chessSolveWhatYouMissed")}
    >
      {loadingWrong ? (
        <span className="flex items-center gap-1 opacity-80">
          <Loader2 className="h-3 w-3 animate-spin" /> {ct("chessSolveAnalyzing")}
        </span>
      ) : wrongExpl ? (
        <div className="space-y-1.5">
          <p>{wrongExpl}</p>
          {!isGame && wrongAiHint ? (
            <p className="border-t border-amber-200/80 pt-1.5 text-[11px] leading-snug text-amber-900/90 dark:border-amber-800/50 dark:text-amber-100/90">
              <span className="font-semibold">{ct("chessSolveNudge")} </span>
              {wrongAiHint}
            </p>
          ) : null}
        </div>
      ) : (
        <p className="opacity-80">{ct("chessSolveTryStrongerThreat")}</p>
      )}
    </FeedbackPanel>
  ) : null;


  /** Step-through of a move and the engine's answer. `mistake` = the line
   *  starts with the move played in the game (red); otherwise a wrong try. */
  function renderLineViewer(data: ConseqData, mistake: boolean, isAnswer = false) {
    const last = data.line.fens.length - 1;
    const atEnd = conseqStep >= last;
    const moverIsMe = conseqStep % 2 === 0;
    const startFull = parseInt(puzzle.fen.split(" ")[5] ?? "1", 10) || 1;
    const startBlack = puzzle.fen.split(" ")[1] === "b";
    return (
      <div className="mt-2 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-0.5 gap-y-0.5 rounded-md border border-zinc-200 bg-white p-1.5 font-mono text-[12px] leading-6 dark:border-zinc-700 dark:bg-zinc-900">
          {data.line.sans.map((san, i) => {
            const isCurrent = i === conseqStep;
            const mine = i % 2 === 0;
            const plyFromWhite = i + (startBlack ? 1 : 0);
            const showNum = plyFromWhite % 2 === 0 || i === 0;
            const num = startFull + Math.floor(plyFromWhite / 2);
            return (
              <span key={i} className="inline-flex items-center">
                {showNum ? (
                  <span className="ml-1 mr-0.5 text-zinc-400">
                    {num}.{plyFromWhite % 2 === 1 ? ".." : ""}
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={() => setConseqStep(i)}
                  className={`rounded px-1 ${
                    isCurrent
                      ? i === 0 && mistake
                        ? "bg-red-600 text-white"
                        : mine
                          ? "bg-emerald-600 text-white"
                          : "bg-zinc-800 text-white dark:bg-zinc-200 dark:text-zinc-900"
                      : i === 0 && !isAnswer
                        ? "font-bold text-red-600 dark:text-red-400"
                        : mine
                          ? "text-emerald-700 hover:bg-zinc-100 dark:text-emerald-400 dark:hover:bg-zinc-800"
                          : "text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  }`}
                >
                  {san}
                </button>
              </span>
            );
          })}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={conseqStep <= 0}
            onClick={() => setConseqStep((i) => Math.max(0, i - 1))}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-700 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
            aria-label={ct("chessSolveGamePrev")}
            title="←"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={atEnd}
            onClick={() => setConseqStep((i) => Math.min(last, i + 1))}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-700 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
            aria-label={ct("chessSolveGameNext")}
            title="→"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <span className="text-[10px] text-zinc-400">← →</span>
          <button
            type="button"
            onClick={() => (mistake || isAnswer ? setViewSrc(null) : handleTryAgain())}
            className="ml-auto rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            {isAnswer ? ct("chessConseqClose") : mistake ? ct("chessSolveBackToPuzzle") : ct("chessSolveTryAgain")}
          </button>
        </div>
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-zinc-600 dark:text-zinc-300">
            {moverIsMe ? ct("chessConseqYourMove") : ct("chessConseqTheirMove")}{" "}
            <span className="font-mono font-semibold">{data.line.sans[conseqStep]}</span>
          </span>
          <span
            className={`rounded px-1.5 font-mono font-semibold ${
              viewMaterial < 0
                ? "bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300"
                : viewMaterial > 0
                  ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                  : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
            }`}
          >
            {ctf("chessConseqMaterial", { n: viewMaterial > 0 ? `+${viewMaterial}` : `${viewMaterial}` })}
          </span>
        </div>
        {/* Fixed heights so the panel does not jump while stepping. */}
        <p
          className={`min-h-[3.25rem] rounded-md px-2 py-1 text-[12px] font-medium ${
            data.notes[conseqStep]
              ? "bg-amber-50 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200"
              : "bg-zinc-50 text-zinc-400 dark:bg-zinc-800/40 dark:text-zinc-500"
          }`}
        >
          {data.notes[conseqStep] || "—"}
        </p>
        <div
          className={`min-h-[4.5rem] rounded-md px-2 py-1 font-semibold ${
            atEnd
              ? isAnswer
                ? "bg-emerald-600 text-white"
                : "bg-red-600 text-white"
              : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"
          }`}
        >
          {atEnd ? (
            <>
              <p>→ {data.verdict}</p>
              <p className="mt-0.5 font-mono text-[11px] font-normal opacity-90">{data.evalChange}</p>
            </>
          ) : (
            <p className="font-normal">{ct("chessConseqStepToEnd")}</p>
          )}
        </div>
      </div>
    );
  }

  // Wrong try in a game puzzle: where it leads (rule-based, no AI).
  const gameTryPanel =
    isGame && tryLine && (result === "wrong" || tryLine === "loading") ? (
      <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-[12px] leading-relaxed text-zinc-800 dark:border-amber-900/60 dark:bg-amber-950/20 dark:text-zinc-200">
        {tryLine === "loading" ? (
          <span className="flex items-center gap-1.5 text-zinc-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> {ct("chessConseqCheckingMove")}
          </span>
        ) : (
          <>
            <p>
              {ctf("chessConseqTryNotBest", { move: tryLine.line.sans[0] ?? "" })}{" "}
              <span className="font-semibold">{tryLine.verdict}</span>
            </p>
            {viewSrc === "tried" ? (
              renderLineViewer(tryLine, false)
            ) : (
              <button
                type="button"
                onClick={() => { setConseqStep(0); setViewSrc("tried"); }}
                className="mt-2 inline-flex w-full items-center justify-center rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-zinc-900 dark:text-amber-200"
              >
                {ct("chessConseqShowTry")}
              </button>
            )}
          </>
        )}
      </div>
    ) : null;

  const answerPanel =
    isGame && result === "solved" && answer ? (
      <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-[12px] leading-relaxed text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800/50 dark:text-zinc-200">
        <p>
          {ctf("chessConseqAnswer", { move: answer.line.sans[0] ?? "" })}{" "}
          <span className="font-semibold text-emerald-700 dark:text-emerald-400">{answer.verdict}</span>
        </p>
        {viewSrc === "answer" ? (
          renderLineViewer(answer, false, true)
        ) : (
          <button
            type="button"
            onClick={() => { setConseqStep(0); setViewSrc("answer"); }}
            className="mt-2 inline-flex w-full items-center justify-center rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200"
          >
            {ct("chessConseqShowTry")}
          </button>
        )}
      </div>
    ) : null;

  const altAcceptedPanel =
    isGame && altAccepted ? (
      <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[12px] text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
        {ctf("chessConseqAltAccepted", {
          cls: CLASSIFICATION_I18N[altAccepted.cls] ? ct(CLASSIFICATION_I18N[altAccepted.cls]!) : altAccepted.cls,
          move: altAccepted.best,
        })}
      </div>
    ) : null;

  return (
    <BoardLayoutShell
      boardLeft={
        isGame
          ? {
              width: { desktop: 36, stacked: 10 },
              render: (edge, mode) =>
                edge > 0 ? (
                  <div className={mode === "desktop" ? "pr-2" : "pr-1"}>
                    <EvaluationBar
                      evaluation={barEval}
                      flipped={boardOrientation === "black"}
                      height={edge}
                      size={mode === "desktop" ? "default" : "slim"}
                      showPercent
                    />
                  </div>
                ) : null,
            }
          : undefined
      }
      left={
        <div className="flex h-full min-h-0 w-full flex-col overflow-hidden">
          <button
            type="button"
            onClick={onBack}
            className="flex shrink-0 items-center gap-1 px-4 pb-1 pt-3 text-xs font-semibold text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden />
            {ct("chessBack")}
          </button>

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain px-4">
              <div className="flex flex-col gap-3 py-2">
                <SidebarTitle
                  eyebrow={
                    tactic
                      ? ct("chessTacticsTitle")
                      : isGame
                      ? gamePuzzle?.kind === "punish"
                        ? `${ct("chessSolveFromMyGame")} · ${ct("chessPunishLabel")}`
                        : ct("chessSolveFromMyGame")
                      : ct("chessSolvePuzzle")
                  }
                  title={title}
                />

                {isGame && gamePuzzle ? (
                  <div className="flex flex-col gap-1 text-xs">
                    {([
                      { side: "w" as const, name: gamePuzzle.whiteName ?? "White" },
                      { side: "b" as const, name: gamePuzzle.blackName ?? "Black" },
                    ]).map((pl) => {
                      const solverIsWhite = playerColor === "white";
                      const meIsWhite = tactic?.owner === "opp" ? !solverIsWhite : solverIsWhite;
                      const isMe = (pl.side === "w") === meIsWhite;
                      return (
                        <div key={pl.side} className="flex items-center gap-2">
                          <span
                            className="inline-block h-3 w-3 shrink-0 rounded-full"
                            style={
                              pl.side === "w"
                                ? { backgroundColor: "#ffffff", border: "2px solid #27272a" }
                                : { backgroundColor: "#18181b", border: "2px solid #18181b" }
                            }
                          />
                          <span className={isMe ? "font-semibold text-zinc-900 dark:text-zinc-100" : "text-zinc-600 dark:text-zinc-400"}>
                            {pl.name}
                            {isMe ? ` (${ct("chessSolveYou")})` : ""}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : null}

                {tactic ? (
                  <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800/50 dark:text-zinc-300">
                    <p>
                      {tactic.owner === "me"
                        ? tactic.found
                          ? ct("chessTacticsSrcMineFound")
                          : ctf("chessTacticsSrcMineMissed", { move: playedMove?.san ?? "?" })
                        : tactic.found
                          ? ct("chessTacticsSrcOppFound")
                          : ctf("chessTacticsSrcOppMissed", { move: playedMove?.san ?? "?" })}
                    </p>
                    {!tactic.found && playedMove ? (
                      viewSrc === "played" && viewData ? (
                        renderLineViewer(viewData, true)
                      ) : (
                        <button
                          type="button"
                          onClick={() => { setConseqStep(0); setViewSrc("played"); }}
                          disabled={typeof consequence !== "object" || consequence === null || checkingMove}
                          className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-700 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900"
                        >
                          {consequence === "loading" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                          {consequence === "error" ? ct("chessSolveConseqError") : ct("chessSolveSeeConsequence")}
                        </button>
                      )
                    ) : null}
                  </div>
                ) : null}

                {isGame && gamePuzzle && playedMove && !tactic ? (
                  <div className="rounded-lg border border-red-200 bg-red-50/60 px-3 py-2 text-xs text-zinc-700 dark:border-red-900/50 dark:bg-red-950/20 dark:text-zinc-300">
                    {gamePuzzle.kind === "punish" ? (
                      <p className="mb-1">
                        {gamePuzzle.prevSan
                          ? ctf("chessPunishOpponentPlayed", { move: gamePuzzle.prevSan })
                          : ct("chessPunishOpponentErred")}
                      </p>
                    ) : null}
                    <p>
                      {gamePuzzle.kind === "punish" ? ct("chessPunishYouPlayed") : ct("chessSolveYouPlayed")}{" "}
                      <span className="font-mono font-bold text-red-700 dark:text-red-300">
                        {playedMove.san}
                      </span>{" "}
                      <span className="text-zinc-500 dark:text-zinc-400">
                        ({swingText(gamePuzzle)})
                      </span>
                    </p>
                    {viewSrc === "played" && viewData ? (
                      renderLineViewer(viewData, true)
                    ) : (
                      <button
                        type="button"
                        onClick={() => { setConseqStep(0); setViewSrc("played"); }}
                        disabled={typeof consequence !== "object" || consequence === null || checkingMove}
                        className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-700 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900"
                      >
                        {consequence === "loading" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                        {consequence === "error" ? ct("chessSolveConseqError") : ct("chessSolveSeeConsequence")}
                      </button>
                    )}
                  </div>
                ) : null}

                <SidebarState
                  tone={result === "solved" ? "done" : "user"}
                  label={result === "solved" ? ct("chessSolveSolved") : ct("chessSolveYourMove")}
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
                        aria-label={sideToMoveLabel}
                      />
                      <span>
                        {tactic
                          ? tactic.owner === "opp"
                            ? ct("chessTacticsPromptOpp")
                            : ct("chessTacticsPrompt")
                          : isGame && gamePuzzle?.kind === "punish"
                          ? ct("chessPunishPrompt")
                          : isGame
                          ? (solMoves.length > 1
                              ? ct("chessSolveFindBestLine")
                              : ct("chessSolveOneMovePrompt"))
                          : ctf("chessSolveFindBestMove", { color: playerColorLabel })}
                      </span>
                    </span>
                  }
                />

                {isGame && gamePuzzle?.prevSan && gamePuzzle.kind !== "punish" ? (
                  <p className="-mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    {ct("chessPrevMoveLabel")}{" "}
                    <span className="font-mono font-semibold text-zinc-800 dark:text-zinc-200">
                      {gamePuzzle.prevSan}
                    </span>
                  </p>
                ) : null}

                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isGame && gamePuzzle ? (
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          tactic
                            ? tactic.owner === "me"
                              ? "bg-sky-100 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300"
                              : "bg-violet-100 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300"
                            : gamePuzzle.kind === "punish"
                            ? "bg-sky-100 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300"
                            : gamePuzzle.classification === "blunder"
                            ? "bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-300"
                            : "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                        }`}
                      >
                        {tactic
                          ? tactic.owner === "me"
                            ? ct("chessTacticsMine")
                            : ct("chessTacticsOpp")
                          : gamePuzzle.kind === "punish"
                          ? ct("chessPunishMissed")
                          : gamePuzzle.classification === "blunder"
                            ? ct("chessSolveBlunder")
                            : ct("chessSolveMistake")}
                      </span>
                    ) : (
                    <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${LEVEL_COLORS[level as PuzzleLevel]}`}>
                      {(() => {
                        const t =
                          isLibrary && !isGame
                            ? puzzleRatingTier((puzzle as LibraryPuzzle).rating)
                            : undefined;
                        return t ? ct(t.nameKey) : ct(LEVEL_I18N_KEYS[level as PuzzleLevel]);
                      })()}
                    </span>
                    )}
                    {isLibrary && !isGame ? (
                      <span className="font-mono text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                        {puzzleRatingToChessCom((puzzle as LibraryPuzzle).rating)}
                      </span>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setFlipped((f) => !f)}
                      aria-pressed={flipped}
                      className="ml-auto shrink-0 rounded p-0.5 text-zinc-500 hover:bg-zinc-200/50 dark:text-zinc-400 dark:hover:bg-zinc-700/50"
                      title={ct("chessSolveFlipBoard")}
                      aria-label={ct("chessSolveFlipBoard")}
                    >
                      <FlipVertical2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setMuted((m) => !m)}
                      className="shrink-0 rounded p-0.5 text-zinc-500 hover:bg-zinc-200/50 dark:text-zinc-400 dark:hover:bg-zinc-700/50"
                      title={muted ? ct("chessSolveUnmute") : ct("chessSolveMute")}
                    >
                      {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  {totalPlayerMoves > 1 && (
                    <div className="mt-2">
                      <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                        <span>
                          {ct("chessSolveMoves")}{" "}
                          {totalPlayerMoves === 0 ? "—" : `${currentPlayerMove}/${totalPlayerMoves}`}
                        </span>
                        <span>{progressPct}%</span>
                      </div>
                      <div className="mb-1 flex items-center justify-center gap-1">
                        <button
                          type="button"
                          title={ct("chessSolvePreviousPosition")}
                          disabled={!canReplayPrev}
                          onClick={goReplayPrev}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 transition enabled:hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-35 dark:border-zinc-600 dark:text-zinc-300 dark:enabled:hover:bg-zinc-800"
                        >
                          <ChevronLeft className="h-4 w-4" aria-hidden />
                        </button>
                        <span className="min-w-[7rem] text-center font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                          {replayCursor === null
                            ? ct("chessSolveLive")
                            : ctf("chessSolveReview", {
                                current: replayCursor + 1,
                                total: playFens.length,
                              })}
                        </span>
                        <button
                          type="button"
                          title={ct("chessSolveNextPosition")}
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
                  )}
                </div>

                <ChessMoveAnnounceChip text={moveAnnounceChip} />

                {result === "solved" && (
                  <div className="flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-1 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400">
                    <Crown className="h-3.5 w-3.5 shrink-0" />
                    <span className="text-[11px] font-semibold">{ct("chessSolveSolvedExclaim")}</span>
                  </div>
                )}

                {!isGame && wrongFeedbackPanel}
                {gameTryPanel}
                {altAcceptedPanel}
                {answerPanel}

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
                                {isGame ? h.label : `${ct("chessSolveMotif")} ${h.label}`}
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
                {result !== "solved" && (
                  hintLevel < HINT_MAX_LEVEL ? (
                    <button
                      type="button"
                      onClick={() => setHintLevel((l) => Math.min(HINT_MAX_LEVEL, l + 1))}
                      className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 py-2 text-[12px] font-semibold text-amber-800 transition hover:bg-amber-100 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200 dark:hover:bg-amber-900/40"
                    >
                      <Lightbulb className="h-3.5 w-3.5" />
                      {ctf("chessSolveHint", { current: hintLevel + 1, max: HINT_MAX_LEVEL })}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleGiveUp}
                      className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-transparent py-2 text-[12px] font-semibold text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-800 dark:border-zinc-600 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                    >
                      <Flag className="h-3.5 w-3.5" /> {ct("chessSolveShowSolution")}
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
                    <Undo2 className="h-4 w-4" /> {ct("chessSolveTryAgain")}
                  </button>
                  <button
                    type="button"
                    onClick={handleGiveUp}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-transparent py-2.5 text-[13px] font-semibold text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-800 dark:border-zinc-600 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                  >
                    <Flag className="h-4 w-4" /> {ct("chessSolveGiveUp")}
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
            label={
              result === "solved"
                ? ct("chessSolveSolved")
                : result === "wrong"
                  ? ct("chessRetry")
                  : ct("chessSolvePuzzle")
            }
            value={result === "solved" ? totalPlayerMoves : currentPlayerMove || "—"}
            unit={totalPlayerMoves <= 1 ? "" : `/ ${totalPlayerMoves} moves`}
          />

          <div className="mt-3">
            <SidebarStatGrid>
              <SidebarStat
                label={ct("chessSolveWrong")}
                value={wrongAttempts}
                tone={wrongAttempts > 0 ? "danger" : "muted"}
              />
              <SidebarStat label={ct("chessSolveProgress")} value={`${progressPct}%`} tone="accent" />
            </SidebarStatGrid>
          </div>

          {isGame ? (
            <div className="mt-3">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400 dark:text-zinc-500">
                {ct("chessWinChance")}
              </p>
              <div className="mt-1.5 flex h-2 w-full overflow-hidden rounded-full bg-zinc-900 ring-1 ring-zinc-300 dark:ring-zinc-600">
                <div
                  className="h-full bg-zinc-100"
                  style={{ width: `${whiteWinPct ?? 50}%`, transition: "width 200ms ease" }}
                />
              </div>
              <div className="mt-1 flex justify-between font-mono text-[11px] font-semibold tabular-nums text-zinc-600 dark:text-zinc-300">
                <span>{whiteWinPct == null ? "…" : ctf("chessWinWhite", { n: whiteWinPct })}</span>
                <span>{whiteWinPct == null ? "" : ctf("chessWinBlack", { n: 100 - whiteWinPct })}</span>
              </div>
            </div>
          ) : null}

          {isGame && wrongFeedbackPanel ? (
            <div className="mt-3">{wrongFeedbackPanel}</div>
          ) : null}


          {/* Moves — 2-column White / Black grid */}
          <div className="mt-4">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400 dark:text-zinc-500">
              {ct("chessSolveMoves")}
            </p>
            <div className="mt-2 pr-1">
              {puzzleMoveHistoryVerbose.length === 0 ? (
                <p className="text-xs italic text-zinc-400 dark:text-zinc-500">
                  {ct("chessSolveMakeMoveLine")}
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
                {ct("chessSolveThemes")}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {themes.map((t) => (
                  <span
                    key={t}
                    className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                  >
                    {tactic
                      ? tacticLabel(t, locale)
                      : t === "from-my-games" ? ct("chessGamesTitle") : t === "punish" ? ct("chessPunishLabel") : t}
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
              title={ct("chessSolveResetPuzzle")}
              className={result === "solved" ? "" : "flex-1"}
            >
              <RefreshCw className="h-4 w-4" />
              {result !== "solved" && <span>{ct("chessSolveReset")}</span>}
            </SidebarButton>
            {result === "solved" && (
              <button
                type="button"
                disabled={nextPuzzleLoading}
                onClick={() => void goNextPuzzle()}
                title={ct("chessSolveNextPuzzleKeys")}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#5d8a4e] px-3 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#4d7c3f] disabled:opacity-60"
              >
                {nextPuzzleLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    {ct("chessSolveNextPuzzle")}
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
              position: viewing ? conseqLine!.fens[conseqStep]! : boardFen,
              onPieceDrop: ({ sourceSquare, targetSquare }) => {
                clearPuzzleSelection();
                return onDrop(sourceSquare, targetSquare ?? "");
              },
              boardOrientation,
              allowDragging:
                !introFen && !viewing && !checkingMove && result !== "solved" && replayAtLiveTip && !coarsePointer,
              allowDrawingArrows: false,
              clearArrowsOnPositionChange: false,
              arrows: viewing
                ? viewMove
                  ? [{
                      startSquare: viewMove.from,
                      endSquare: viewMove.to,
                      color:
                        conseqStep === 0 && viewSrc !== "answer"
                          ? PUZZLE_ARROW_WRONG
                          : conseqStep % 2 === 0
                            ? PUZZLE_ARROW_USER
                            : PUZZLE_ARROW_OPPONENT,
                    }]
                  : []
                : moveArrows,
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
                        boardOrientation === "white"
                          ? "inset 0 -4px 0 0 rgba(255,255,255,0.95), 0 6px 18px -6px rgba(255,255,255,0.5)"
                          : "inset 0 -4px 0 0 rgba(0,0,0,0.85), 0 6px 18px -6px rgba(0,0,0,0.45)"
                      }`,
                transition: "box-shadow 0.2s",
                borderRadius: 0,
                border: "none",
              },
              squareStyles: viewing
                ? viewMove
                  ? squareStylesForLastMove(viewMove.from, viewMove.to, conseqStep % 2 === 0 ? "user" : "opponent")
                  : {}
                : { ...squareStyles, ...puzzleLegalStyles },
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
              title={playerTurnLabel}
              aria-label={playerTurnLabel}
            />
          )}
        </>
      )}
    </BoardLayoutShell>
  );
}


