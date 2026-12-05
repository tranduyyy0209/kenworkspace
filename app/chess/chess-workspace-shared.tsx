"use client";
import React from "react";
import { Chess } from "chess.js";
import type { ChessTranslationKey } from "@/lib/chess/chess-i18n";
import type { LibraryPuzzle, PuzzleLevel } from "@/lib/chess-types";

export const LIBRARY_PAGE_SIZE = 20;

function ratingToPuzzleLevel(rating: number): PuzzleLevel {
  if (rating < 1500) return "beginner";
  if (rating < 1800) return "intermediate";
  if (rating < 2100) return "hard";
  return "expert";
}

type LichessDailyPuzzle = {
  puzzle: { id: string; rating: number; themes: string[]; initialPly: number; solution: string[] };
  game: { pgn: string };
};

type Mode = "home" | "play-lobby" | "play-game" | "puzzles" | "puzzle-solve" | "game-review" | "opening-trainer" | "endgame-trainer";

export type PuzzleSort = "popular" | "random" | "hardest" | "easiest";

/** Migrate legacy stored sort values (from sessionStorage / older URLs) onto
 *  the current set. "newest" was retired because Lichess puzzle IDs aren't
 *  time-ordered and "rating_*" duplicates "hardest"/"easiest". */
export function normalizeSort(raw: string | null | undefined): PuzzleSort {
  switch (raw) {
    case "popular":
    case "random":
    case "hardest":
    case "easiest":
      return raw;
    case "rating_desc":
      return "hardest";
    case "rating_asc":
      return "easiest";
    case "newest":
    default:
      return "popular";
  }
}

/** Snapshot of puzzle list position for "Next puzzle" without losing filters across routes. */
/** Puzzle-rating tiers offered in the library (all inside the Expert
 *  bucket). Ratings are Lichess puzzle ratings; the UI shows them as an
 *  approximate chess.com rapid Elo via `CHESS_COM_RAPID_OFFSET`. */
export const PUZZLE_RATING_TIERS = [
  { key: "t1900", level: 1, nameKey: "chessTierName1", min: 1900, max: 2099 },
  { key: "t2100", level: 2, nameKey: "chessTierName2", min: 2100, max: 2299 },
  { key: "t2300", level: 3, nameKey: "chessTierName3", min: 2300, max: undefined },
] as const satisfies readonly {
  key: string;
  level: number;
  nameKey: ChessTranslationKey;
  min: number;
  max: number | undefined;
}[];
export type PuzzleRatingTierKey = (typeof PUZZLE_RATING_TIERS)[number]["key"];
export const DEFAULT_PUZZLE_RATING_TIER: PuzzleRatingTierKey = "t1900";

/** Rough rule of thumb: chess.com rapid Elo ≈ Lichess puzzle rating − 400.
 *  (Lichess ratings run ~250–300 above chess.com, and puzzle ratings run
 *  above game ratings because the "there is a tactic" cue is given.)
 *  An estimate only — tweak this one number if the tiers feel off. */
export const CHESS_COM_RAPID_OFFSET = 400;

export function puzzleRatingToChessCom(rating: number): number {
  return rating - CHESS_COM_RAPID_OFFSET;
}

export function findPuzzleRatingTier(key: string | null | undefined) {
  return PUZZLE_RATING_TIERS.find((t) => t.key === key);
}

/** Tier a Lichess puzzle rating falls into, if any (below 1900 → none). */
export function puzzleRatingTier(rating: number) {
  return PUZZLE_RATING_TIERS.find(
    (t) => rating >= t.min && (t.max == null || rating <= t.max),
  );
}

/** Defense modes in the puzzle library. Themes are OR-matched
 *  (`anyThemes`). Lichess only tags two genuinely defensive themes:
 *  `defensiveMove` (find the defense) and `equality` (save the game). */
export const PUZZLE_DEFENSE_MODES = [
  { key: "all", nameKey: "chessDefenseAll", themes: [] },
  { key: "defense", nameKey: "chessDefenseAny", themes: ["defensiveMove", "equality"] },
] as const satisfies readonly {
  key: string;
  nameKey: ChessTranslationKey;
  themes: readonly string[];
}[];
export type PuzzleDefenseModeKey = (typeof PUZZLE_DEFENSE_MODES)[number]["key"];

export function findPuzzleDefenseMode(key: string | null | undefined) {
  return PUZZLE_DEFENSE_MODES.find((m) => m.key === key);
}

export type LibraryPuzzleNav = {
  level: PuzzleLevel;
  /** OR theme filter (defense modes). */
  anyThemes?: string[];
  /** Puzzle-rating window (Lichess rating) the list was filtered by. */
  ratingMin?: number;
  ratingMax?: number;
  /** Multi-select theme filter — comma-joined for the API. Single-select
   *  pages should pass a 0/1-element array. */
  themes: string[];
  /** Multi-select opening filter (family or variation keys). */
  openings: string[];
  sort: PuzzleSort;
  page: number;
  index: number;
  pageItems: LibraryPuzzle[];
  total: number;
};

const PUZZLE_NAV_STORAGE_KEY = "ken_chess_puzzle_library_nav";
/** Last chess feature used (for home “resume session”). */
export const CHESS_LAST_ACTIVITY_KEY = "ken_chess_last_activity";

export type ChessHomeActivity =
  | "play-lobby"
  | "puzzles"
  | "opening-trainer"
  | "endgame-trainer";

export function mapModeToHomeActivity(mode: Mode): ChessHomeActivity | null {
  switch (mode) {
    case "play-lobby":
    case "play-game":
      return "play-lobby";
    case "puzzles":
    case "puzzle-solve":
      return "puzzles";
    case "opening-trainer":
      return "opening-trainer";
    case "endgame-trainer":
      return "endgame-trainer";
    default:
      return null;
  }
}

export function formatChessRelativeTime(at: number): string {
  const s = Math.floor((Date.now() - at) / 1000);
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function writePuzzleLibraryNav(nav: LibraryPuzzleNav) {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(PUZZLE_NAV_STORAGE_KEY, JSON.stringify(nav));
  } catch { /* ignore quota */ }
}

export function readPuzzleLibraryNav(): LibraryPuzzleNav | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(PUZZLE_NAV_STORAGE_KEY);
    if (!raw) return null;
    // The LibraryPuzzleNav shape evolved from { theme, q } singles to
    // { themes, openings, search } arrays/strings. Migrate the old shape
    // forward so existing session entries don't crash the next-puzzle flow.
    const parsed = JSON.parse(raw) as Partial<LibraryPuzzleNav> & {
      theme?: string;
      q?: string;
    };
    return {
      level: parsed.level ?? "beginner",
      ratingMin: typeof parsed.ratingMin === "number" ? parsed.ratingMin : undefined,
      anyThemes: Array.isArray(parsed.anyThemes) ? parsed.anyThemes : undefined,
      ratingMax: typeof parsed.ratingMax === "number" ? parsed.ratingMax : undefined,
      themes: Array.isArray(parsed.themes)
        ? parsed.themes
        : parsed.theme
          ? [parsed.theme]
          : [],
      openings: Array.isArray(parsed.openings) ? parsed.openings : [],
      sort: normalizeSort(parsed.sort ?? null),
      page: parsed.page ?? 1,
      index: parsed.index ?? 0,
      pageItems: parsed.pageItems ?? [],
      total: parsed.total ?? 0,
    };
  } catch {
    return null;
  }
}

export function clearPuzzleLibraryNav() {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(PUZZLE_NAV_STORAGE_KEY);
  } catch { /* ignore */ }
}

export type TimeControl = { label: string; mins: number; inc: number };

export type ChatMsg = { id: string; sender: "white" | "black"; text: string; ts: number };

// ─── Constants ────────────────────────────────────────────────────────────────

export const LEVEL_COLORS: Record<PuzzleLevel, string> = {
  beginner:     "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400",
  intermediate: "bg-amber-100  text-amber-700  dark:bg-amber-900/30  dark:text-amber-400",
  hard:         "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400",
  expert:       "bg-red-100    text-red-700    dark:bg-red-900/30    dark:text-red-400",
};
const LEVEL_KEYS: Record<PuzzleLevel, ChessTranslationKey> = {
  beginner: "chessBeginner",
  intermediate: "chessIntermediate",
  hard: "chessHard",
  expert: "chessExpert",
};

export function getLevelLabel(
  ct: (key: ChessTranslationKey) => string,
  level: PuzzleLevel,
): string {
  return ct(LEVEL_KEYS[level]);
}

/** @deprecated Use getLevelLabel(ct, level) instead */
export const LEVEL_LABELS: Record<PuzzleLevel, string> = {
  beginner: "Beginner", intermediate: "Intermediate", hard: "Hard", expert: "Expert",
};

// ─── Puzzle library card visuals ──────────────────────────────────────────────

/**
 * Tag pill styling for puzzle cards.
 * Default: a single neutral pill — keeps cards quiet even with 3 tags.
 * Exception: anything mate-related stays subtle red so the mate hint stands out.
 */
/** Tag colour by theme group, not by substring. The earlier substring rule
 *  ("any theme containing 'mate' is red") false-matched things like
 *  "mateInOne" + the literal "mate" eyebrow but also drifted onto unrelated
 *  themes once new keys were added. Group-based is unambiguous and stable
 *  as the catalogue grows. */
const TAG_GROUP_COLORS: Record<string, string> = {
  recommended: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300",
  phases:      "bg-sky-50 text-sky-700 dark:bg-sky-950/30 dark:text-sky-300",
  motifs:      "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400",
  advanced:    "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/30 dark:text-indigo-300",
  mates:       "bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-300",
  lengths:     "bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-300",
  origin:      "bg-purple-50 text-purple-700 dark:bg-purple-950/30 dark:text-purple-300",
};
const TAG_NEUTRAL = "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400";

export function puzzleTagAccentClasses(
  theme: string,
  themeToGroup?: Map<string, string>,
): string {
  const groupId = themeToGroup?.get(theme);
  if (groupId && TAG_GROUP_COLORS[groupId]) return TAG_GROUP_COLORS[groupId];
  return TAG_NEUTRAL;
}

const PUZZLE_PIECE_GLYPH: Record<string, string> = {
  K: "♔", Q: "♕", R: "♖", B: "♗", N: "♘", P: "♙",
  k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟",
};

/**
 * Static FEN preview rendered as a CSS grid — lightweight (no chessboard chunk).
 *
 * Memoized: a typical puzzle library page renders 20 of these (1280 cells), so
 * any parent re-render (filter / search / hover / sort) without memoization would
 * rebuild the entire grid. The component is purely a function of `fen` + `size`.
 */
export const PuzzleMiniBoard = React.memo(function PuzzleMiniBoard({
  fen,
  size = 120,
}: {
  fen: string;
  size?: number;
}) {
  const board: (string | null)[][] = [];
  const boardField = fen.split(" ")[0] ?? "";
  for (const row of boardField.split("/")) {
    const r: (string | null)[] = [];
    for (const ch of row) {
      if (/[1-8]/.test(ch)) {
        for (let i = 0; i < parseInt(ch, 10); i++) r.push(null);
      } else {
        r.push(ch);
      }
    }
    while (r.length < 8) r.push(null);
    board.push(r);
  }
  while (board.length < 8) board.push(Array(8).fill(null));

  const cellPx = size / 8;
  return (
    <div
      className="overflow-hidden rounded shadow-sm ring-1 ring-zinc-900/70 dark:ring-zinc-700"
      style={{ width: size, height: size }}
    >
      <div
        className="grid grid-cols-8 grid-rows-8"
        style={{ width: size, height: size }}
        aria-hidden
      >
        {board.flatMap((row, r) =>
          row.map((piece, f) => {
            const isLight = (r + f) % 2 === 0;
            const isWhite = piece && piece === piece.toUpperCase();
            return (
              <div
                key={`${r}-${f}`}
                style={{
                  backgroundColor: isLight ? "#EEEED2" : "#4a7c3f",
                  fontSize: cellPx * 0.95,
                  lineHeight: 1,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: isWhite ? "#fafafa" : "#1a1a1a",
                  textShadow: isWhite
                    ? "0 1px 1px rgba(0,0,0,0.55)"
                    : "0 1px 1px rgba(255,255,255,0.35)",
                }}
              >
                {piece ? PUZZLE_PIECE_GLYPH[piece] ?? "" : ""}
              </div>
            );
          }),
        )}
      </div>
    </div>
  );
});

export function getTimeControlsPopular(
  ct: (key: ChessTranslationKey) => string,
): TimeControl[] {
  return [
    { label: ct("chessBullet_1_0"), mins: 1, inc: 0 },
    { label: ct("chessBlitz_3_2"), mins: 3, inc: 2 },
    { label: ct("chessBlitz_5_0"), mins: 5, inc: 0 },
    { label: ct("chessRapid_10_0"), mins: 10, inc: 0 },
    { label: ct("chessUnlimited"), mins: 0, inc: 0 },
  ];
}

export function getTimeControlsAll(
  ct: (key: ChessTranslationKey) => string,
): TimeControl[] {
  return [
    ...getTimeControlsPopular(ct),
    { label: ct("chessBullet_2_1"), mins: 2, inc: 1 },
    { label: ct("chessBlitz_3_0"), mins: 3, inc: 0 },
    { label: ct("chessRapid_10_5"), mins: 10, inc: 5 },
    { label: ct("chessClassical_30_0"), mins: 30, inc: 0 },
  ];
}

/** @deprecated Use getTimeControlsPopular(ct) instead */
export const TIME_CONTROLS_POPULAR: TimeControl[] = [
  { label: "Bullet 1+0",  mins: 1,  inc: 0 },
  { label: "Blitz 3+2",   mins: 3,  inc: 2 },
  { label: "Blitz 5+0",   mins: 5,  inc: 0 },
  { label: "Rapid 10+0",  mins: 10, inc: 0 },
  { label: "Unlimited",   mins: 0,  inc: 0 },
];

const TIME_CONTROLS_MORE: TimeControl[] = [
  { label: "Bullet 2+1",    mins: 2,  inc: 1 },
  { label: "Blitz 3+0",     mins: 3,  inc: 0 },
  { label: "Rapid 10+5",    mins: 10, inc: 5 },
  { label: "Classical 30+0",mins: 30, inc: 0 },
];

/** @deprecated Use getTimeControlsAll(ct) instead */
export const TIME_CONTROLS = [...TIME_CONTROLS_POPULAR, ...TIME_CONTROLS_MORE];

// ─── Sound ────────────────────────────────────────────────────────────────────

const audioCache = new Map<string, HTMLAudioElement>();
export function playSound(type: "move" | "capture" | "check" | "castle" | "notify" | "wrong", muted: boolean) {
  if (muted || typeof window === "undefined") return;
  const cacheKey = type === "wrong" ? "wrong" : type;
  const src = type === "wrong" ? "/sounds/chess/move.mp3" : `/sounds/chess/${type}.mp3`;
  let el = audioCache.get(cacheKey);
  if (!el) {
    el = new Audio(src);
    if (type === "wrong") el.volume = 0.42;
    audioCache.set(cacheKey, el);
  }
  el.currentTime = 0;
  el.play().catch(() => {});
}

// ─── Clock helpers ────────────────────────────────────────────────────────────

export function formatClock(ms: number): string {
  if (ms <= 0) return "0:00";
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export async function fetchLichessPuzzleAsLibraryShape(
  id: string,
): Promise<LibraryPuzzle | null> {
  try {
    const res = await fetch(
      `https://lichess.org/api/puzzle/${encodeURIComponent(id)}`,
      { cache: "no-store" },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as LichessDailyPuzzle;

    const initialPly = data.puzzle.initialPly;
    if (typeof initialPly !== "number" || initialPly < 1) return null;

    // FEN at initialPly - 1 (one ply BEFORE the puzzle position)
    const setupBoard = new Chess();
    setupBoard.loadPgn(data.game.pgn, { strict: false });
    const history = setupBoard.history({ verbose: true });
    if (initialPly - 1 >= history.length) return null;

    const replay = new Chess();
    for (let i = 0; i < initialPly - 1; i++) {
      const m = history[i];
      replay.move({ from: m.from, to: m.to, promotion: m.promotion });
    }
    const fenBeforeSetup = replay.fen();

    const setup = history[initialPly - 1];
    const setupUci = `${setup.from}${setup.to}${setup.promotion ?? ""}`;

    return {
      id: data.puzzle.id,
      fen: fenBeforeSetup,
      moves: [setupUci, ...data.puzzle.solution],
      rating: data.puzzle.rating,
      themes: data.puzzle.themes ?? [],
      level: ratingToPuzzleLevel(data.puzzle.rating),
    };
  } catch {
    return null;
  }
}