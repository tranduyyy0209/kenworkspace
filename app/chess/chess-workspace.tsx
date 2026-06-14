"use client";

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

const PuzzleLibrary = dynamic(
  () => import("./chess-puzzle-modes").then((m) => m.PuzzleLibrary),
  { ssr: false, loading: () => <ChessSectionSkeleton label="Loading puzzles…" /> },
);

const HomeView = dynamic(
  () => import("./chess-home-view").then((m) => m.HomeView),
  { ssr: false, loading: () => <ChessSectionSkeleton label="Loading…" /> },
);
const PlayLobby = dynamic(
  () => import("./chess-play-lobby").then((m) => m.PlayLobby),
  { ssr: false, loading: () => <ChessSectionSkeleton label="Loading lobby…" /> },
);
const PlayGame = dynamic(
  () => import("./chess-play-game").then((m) => m.PlayGame),
  { ssr: false, loading: () => <ChessSectionSkeleton label="Loading game…" /> },
);

const PuzzleSolve = dynamic(
  () => import("./chess-puzzle-modes").then((m) => m.PuzzleSolve),
  { ssr: false, loading: () => <ChessSectionSkeleton label="Loading puzzle…" /> },
);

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

type Mode = "home" | "play-lobby" | "play-game" | "puzzles" | "puzzle-solve" | "game-review" | "opening-trainer" | "endgame-trainer" | "puzzle-rush";

import {
  CHESS_LAST_ACTIVITY_KEY,
  clearPuzzleLibraryNav,
  fetchLichessPuzzleAsLibraryShape,
  LIBRARY_PAGE_SIZE,
  mapModeToHomeActivity,
  normalizeSort,
  readPuzzleLibraryNav,
  TIME_CONTROLS_POPULAR,
  writePuzzleLibraryNav,
  type LibraryPuzzleNav,
  type PuzzleSort,
  type TimeControl,
} from "./chess-workspace-shared";

export function ChessWorkspace({
  initialLibraryPuzzleId,
  initialRoom,
  initialMode,
}: {
  initialLibraryPuzzleId?: string;
  initialRoom?: ChessGame;
  initialMode?: Mode;
} = {}) {
  const router = useRouter();
  const pathname = usePathname();
  const { user } = useAuth();
  const [mode, setMode]           = useState<Mode>(() =>
    initialMode
      ? initialMode
      : initialRoom
        ? "play-game"
        : initialLibraryPuzzleId
          ? "puzzle-solve"
          : "home",
  );
  const [game, setGame]           = useState<ChessGame | null>(initialRoom ?? null);
  const [createdGame, setCreatedGame] = useState<ChessGame | null>(null); // waiting in lobby
  const [joinCode, setJoinCode]   = useState("");
  const [joining, setJoining]     = useState(false);
  const [creating, setCreating]   = useState(false);
  const [tc, setTc]               = useState<TimeControl>(TIME_CONTROLS_POPULAR[2]); // Blitz 5+0
  const [color, setColor]         = useState<"white" | "black" | "random">("random");
  const [activePuzzle, setActivePuzzle] = useState<LibraryPuzzle | BuiltInPuzzle | null>(null);
  const [puzzleRouteLoading, setPuzzleRouteLoading] = useState(!!initialLibraryPuzzleId);
  const [puzzleRouteError, setPuzzleRouteError] = useState<string | null>(null);
  const [reviewPgn, setReviewPgn]         = useState("");
  const [reviewGameId, setReviewGameId]   = useState<string | undefined>(undefined);
  const [reviewPlayers, setReviewPlayers] = useState<{ white: string; black: string }>({ white: "White", black: "Black" });

  async function handleCreateGame() {
    setCreating(true);
    try {
      const g = await createChessGame();
      // Navigate to the room route — this makes the URL shareable and refresh-safe
      router.push(`/chess/room/${g.roomCode}`);
    } catch { toast.error("Failed to create game"); }
    finally { setCreating(false); }
  }

  function handleEnterGame(g: ChessGame) {
    setGame(g);
    setCreatedGame(null);
    setMode("play-game");
  }

  async function handleJoinGame() {
    const code = joinCode.trim().toUpperCase();
    if (!code) return;
    setJoining(true);
    try {
      // Navigate to room route — the room page handles joining
      router.push(`/chess/room/${code}`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Game not found"); }
    finally { setJoining(false); }
  }

  function goHome() {
    if (pathname?.startsWith("/chess/puzzles/") || pathname?.startsWith("/chess/room/")) {
      router.push("/chess");
    }
    setMode("home");
    setGame(null);
    setCreatedGame(null);
    setActivePuzzle(null);
    clearPuzzleLibraryNav();
    clearGamePuzzleNav();
  }

  const advanceToNextLibraryPuzzle = useCallback(async () => {
    const nav = readPuzzleLibraryNav();
    if (!nav) {
      toast.error("Open puzzles from the list to chain to the next puzzle.");
      return;
    }

    let newNav: LibraryPuzzleNav;
    let nextId: string;

    if (nav.index + 1 < nav.pageItems.length) {
      const next = nav.pageItems[nav.index + 1]!;
      newNav = { ...nav, index: nav.index + 1 };
      nextId = next.id;
    } else {
      const totalPages = Math.max(1, Math.ceil(nav.total / LIBRARY_PAGE_SIZE));
      const nextPage = nav.page >= totalPages ? 1 : nav.page + 1;
      const offset = (nextPage - 1) * LIBRARY_PAGE_SIZE;
      const params = new URLSearchParams({
        level: nav.level,
        limit: String(LIBRARY_PAGE_SIZE),
        offset: String(offset),
        sort: nav.sort,
      });
      if (nav.themes.length) params.set("themes", nav.themes.join(","));
      if (nav.openings.length) params.set("openings", nav.openings.join(","));

      const res = await authFetch(`/api/chess/puzzles/library?${params}`);
      const data = (await res.json()) as { items: LibraryPuzzle[]; total: number; error?: string };
      if (!res.ok) {
        toast.error(data.error ?? "Could not load the next page.");
        return;
      }
      const filtered = data.items.filter((p) => p.level === nav.level);
      if (filtered.length === 0) {
        toast.error("No more puzzles in this filter.");
        return;
      }
      const next = filtered[0]!;
      newNav = { ...nav, page: nextPage, index: 0, pageItems: filtered, total: data.total };
      nextId = next.id;
    }

    writePuzzleLibraryNav(newNav);
    router.replace(`/chess/puzzles/${encodeURIComponent(nextId)}`);
  }, [router]);

  const advanceToNextGamePuzzle = useCallback(async () => {
    const nav = readGamePuzzleNav();
    if (!nav || nav.pageItems.length === 0) {
      toast.error("Open puzzles from the list to chain to the next puzzle.");
      return;
    }

    let newNav: GamePuzzleNav;
    let nextId: string;

    if (nav.index + 1 < nav.pageItems.length) {
      const next = nav.pageItems[nav.index + 1]!;
      newNav = { ...nav, index: nav.index + 1 };
      nextId = next.id;
    } else {
      const totalPages = Math.max(1, Math.ceil(nav.total / GAME_PUZZLES_PAGE_SIZE));
      const nextPage = nav.page >= totalPages ? 1 : nav.page + 1;
      const offset = (nextPage - 1) * GAME_PUZZLES_PAGE_SIZE;
      const params = new URLSearchParams({
        sort: nav.sort,
        limit: String(GAME_PUZZLES_PAGE_SIZE),
        offset: String(offset),
      });
      if (nav.classification) params.set("classification", nav.classification);
      if (nav.gameId) params.set("gameId", nav.gameId);

      const res = await authFetch(`/api/chess/game-puzzles?${params}`);
      const data = (await res.json()) as {
        items: { id: string }[];
        total: number;
        error?: string;
      };
      if (!res.ok) {
        toast.error(data.error ?? "Could not load the next page.");
        return;
      }
      if (data.items.length === 0) {
        toast.error("No more puzzles in this filter.");
        return;
      }
      const next = data.items[0]!;
      newNav = {
        ...nav,
        page: nextPage,
        index: 0,
        pageItems: data.items.map((i) => ({ id: i.id })),
        total: data.total,
      };
      nextId = next.id;
    }

    writeGamePuzzleNav(newNav);
    router.replace(`/chess/puzzles/${encodeURIComponent(nextId)}`);
  }, [router]);

  const advanceToNextPuzzle = useCallback(async () => {
    const currentId = initialLibraryPuzzleId;
    if (!currentId) return;
    if (currentId.startsWith("gp_")) {
      const gn = readGamePuzzleNav();
      if (gn?.pageItems.some((x) => x.id === currentId)) {
        await advanceToNextGamePuzzle();
        return;
      }
    }
    const ln = readPuzzleLibraryNav();
    if (ln?.pageItems?.length && ln.pageItems.some((x) => x.id === currentId)) {
      await advanceToNextLibraryPuzzle();
      return;
    }
    toast.error("Open puzzles from the list to chain to the next puzzle.");
  }, [initialLibraryPuzzleId, advanceToNextLibraryPuzzle, advanceToNextGamePuzzle]);

  useEffect(() => {
    const act = mapModeToHomeActivity(mode);
    if (!act) return;
    try {
      localStorage.setItem(
        CHESS_LAST_ACTIVITY_KEY,
        JSON.stringify({ mode: act, at: Date.now() }),
      );
    } catch {
      /* ignore quota */
    }
  }, [mode]);

  useEffect(() => {
    if (!initialLibraryPuzzleId) {
      setPuzzleRouteLoading(false);
      setPuzzleRouteError(null);
      return;
    }

    setActivePuzzle(null);
    let cancelled = false;
    setPuzzleRouteLoading(true);
    setPuzzleRouteError(null);

    void (async () => {
      try {
        const res = await authFetch(
          `/api/chess/puzzles/by-id?id=${encodeURIComponent(initialLibraryPuzzleId)}`,
        );
        const data = (await res.json()) as { puzzle?: LibraryPuzzle; error?: string };

        let p: LibraryPuzzle | null = null;

        if (res.ok && data.puzzle) {
          p = data.puzzle;
        } else if (res.status === 404) {
          // Fall back to Lichess so daily puzzles + any Lichess id work even
          // when our local mirror doesn't have the entry.
          p = await fetchLichessPuzzleAsLibraryShape(initialLibraryPuzzleId);
        }

        if (!p) throw new Error(data.error ?? "Puzzle not found");
        if (cancelled) return;

        setActivePuzzle(p);

        const nav = readPuzzleLibraryNav();
        if (nav) {
          if (nav.pageItems[nav.index]?.id !== p.id) {
            const idx = nav.pageItems.findIndex((x) => x.id === p.id);
            if (idx >= 0) writePuzzleLibraryNav({ ...nav, index: idx });
          }
        }
        const gn = readGamePuzzleNav();
        if (gn && p.id.startsWith("gp_")) {
          const gIdx = gn.pageItems.findIndex((x) => x.id === p.id);
          if (gIdx >= 0 && gn.index !== gIdx) {
            writeGamePuzzleNav({ ...gn, index: gIdx });
          }
        }
        setMode("puzzle-solve");
      } catch (e) {
        if (!cancelled) {
          setPuzzleRouteError(e instanceof Error ? e.message : "Failed to load puzzle");
          setActivePuzzle(null);
        }
      } finally {
        if (!cancelled) setPuzzleRouteLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [initialLibraryPuzzleId]);

  function handleReview(pgn: string, white: string, black: string, gameId?: string) {
    setReviewPgn(pgn);
    setReviewGameId(gameId);
    setReviewPlayers({ white, black });
    setMode("game-review");
  }

  const headerTitle = {
    home:               "Chess",
    "play-lobby":       "Play with Friend",
    "play-game":        `Room: ${game?.roomCode ?? ""}`,
    puzzles:            "Puzzles",
    "puzzle-solve":     activePuzzle ? ("title" in activePuzzle ? activePuzzle.title : `Puzzle • ${activePuzzle.rating}`) : "Puzzle",
    "game-review":      "Game Review",
    "opening-trainer":  "Opening Trainer",
    "endgame-trainer":  "Endgame Trainer",
    "puzzle-rush":      "Puzzle Rush",
  }[mode];

  const playGameActive = mode === "play-game" && game;
  const puzzleSolveFill =
    mode === "puzzle-solve" &&
    Boolean(activePuzzle) &&
    (!initialLibraryPuzzleId || (!puzzleRouteLoading && !puzzleRouteError));

  // All board-showing modes use overflow-hidden (they handle scroll internally).
  // The home view is also self-contained — it sizes itself to fit the viewport.
  const boardModeActive =
    playGameActive ||
    puzzleSolveFill ||
    mode === "home" ||
    mode === "opening-trainer" ||
    mode === "endgame-trainer" ||
    mode === "puzzle-rush";

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <div
        className={
          boardModeActive
            ? "flex min-h-0 flex-1 flex-col overflow-hidden"
            : "flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden overscroll-y-contain"
        }
      >
        {mode === "home" && (
          <HomeView
            onPlay={() => router.push("/chess/play")}
            // Navigate to /chess/puzzles instead of just flipping internal
            // mode state — keeps the URL meaningful so deep-links and the
            // browser back button work as the user expects.
            onPuzzles={() => router.push("/chess/puzzles")}
            onOpenings={() => router.push("/chess/openings")}
            onEndgames={() => setMode("endgame-trainer")}
            onRush={() => setMode("puzzle-rush")}
          />
        )}
        {mode === "play-lobby" && (
          <PlayLobby
            joinCode={joinCode} setJoinCode={setJoinCode}
            creating={creating} joining={joining}
            tc={tc} setTc={setTc}
            color={color} setColor={setColor}
            createdGame={createdGame}
            onCreate={handleCreateGame}
            onEnterGame={handleEnterGame}
            onJoin={handleJoinGame}
            onBack={goHome}
          />
        )}
        {mode === "play-game" && game && user && (
          <PlayGame
            initialGame={game} userId={user.id} userName={user.username}
            tc={tc} onBack={goHome}
            onReview={(pgn, white, black, gameId) => handleReview(pgn, white, black, gameId)}
          />
        )}
        {mode === "game-review" && reviewPgn && (
          <GameReview
            pgn={reviewPgn}
            gameId={reviewGameId}
            whitePlayer={reviewPlayers.white}
            blackPlayer={reviewPlayers.black}
            onBack={() => setMode("play-game")}
          />
        )}
        {mode === "puzzles" && (
          <PuzzleLibrary
            // On /chess/puzzles the back arrow returns to the chess hub via
            // URL; on the legacy in-page mount (e.g. mobile flow that hasn't
            // been migrated yet) it falls back to the internal goHome.
            onBack={() => {
              if (pathname === "/chess/puzzles") {
                router.push("/chess");
              } else {
                goHome();
              }
            }}
            onSolve={(p, nav) => {
              writePuzzleLibraryNav(nav);
              router.push(`/chess/puzzles/${encodeURIComponent(p.id)}`);
            }}
          />
        )}
        {mode === "puzzle-solve" && initialLibraryPuzzleId && puzzleRouteLoading && (
          <ChessSectionSkeleton label="Loading puzzle…" />
        )}
        {mode === "puzzle-solve" && initialLibraryPuzzleId && puzzleRouteError && (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8">
            <p className="text-center text-sm font-medium text-red-600 dark:text-red-400">{puzzleRouteError}</p>
            <button
              type="button"
              onClick={() => router.push("/chess")}
              className="rounded-xl bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
            >
              Back to Chess
            </button>
          </div>
        )}
        {mode === "puzzle-solve" && activePuzzle && (!initialLibraryPuzzleId || (!puzzleRouteLoading && !puzzleRouteError)) && (
          <PuzzleSolve
            key={"id" in activePuzzle ? activePuzzle.id : "builtin"}
            puzzle={activePuzzle}
            onBack={() => {
              const pid = "id" in activePuzzle ? activePuzzle.id : "";
              if (pid.startsWith("gp_")) {
                router.push("/chess/games");
              } else {
                router.push("/chess/puzzles");
              }
            }}
            onNextPuzzle={initialLibraryPuzzleId ? advanceToNextPuzzle : undefined}
          />
        )}
        {mode === "opening-trainer" && <OpeningTrainer onBack={goHome} />}
        {mode === "endgame-trainer" && <EndgameTrainer onBack={goHome} />}
        {mode === "puzzle-rush" && (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <PuzzleRush onBack={goHome} />
          </div>
        )}
      </div>
    </div>
  );
}

export { PlayLobby } from "./chess-play-lobby";
export {
  TIME_CONTROLS_POPULAR,
  type TimeControl,
} from "./chess-workspace-shared";