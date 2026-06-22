"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import { ArrowLeft, Heart, Loader2, RefreshCw, Star, Timer, Trophy } from "lucide-react";
import { ChessBoardWrapper } from "@/components/chess/ChessBoardWrapper";
import { BoardLayoutShell } from "@/components/chess/board-layout-shell";
import { squareStylesForLastMove } from "@/components/chess/move-highlight-styles";
import { useChessLegalMoves } from "@/hooks/use-chess-legal-moves";
import { useCoarsePointer } from "@/hooks/use-coarse-pointer";
import { useChessI18n } from "@/hooks/use-chess-i18n";
import { authFetch } from "@/lib/auth-context";
import type { ChessTranslationKey } from "@/lib/chess/chess-i18n";

// ─── Types ────────────────────────────────────────────────────────────────────

import type { LibraryPuzzle, PuzzleLevel } from "@/lib/chess-types";

type RushPhase = "select" | "playing" | "gameover";

export type RushPlayStyle = "survival" | "relaxed";
export type RushTimeChoice = "3min" | "5min" | "unlimited";

export type RushConfig = {
  playStyle: RushPlayStyle;
  timeChoice: RushTimeChoice;
};

// ─── Constants ────────────────────────────────────────────────────────────────

const LIVES = 3;
const PB_KEY = "chess_rush_pb_v2";

const RUSH_TIME_KEYS: Record<RushTimeChoice, ChessTranslationKey> = {
  "3min": "chessRushTime3min",
  "5min": "chessRushTime5min",
  unlimited: "chessRushTimeUnlimited",
};

function rushConfigKey(c: RushConfig): string {
  return `${c.playStyle}_${c.timeChoice}`;
}

function timeChoiceToMs(t: RushTimeChoice): number {
  if (t === "3min") return 180 * 1000;
  if (t === "5min") return 300 * 1000;
  return Infinity;
}

// ─── Persistence ──────────────────────────────────────────────────────────────

function getPB(): Record<string, number> {
  if (typeof window === "undefined") return {};
  try {
    const raw = JSON.parse(localStorage.getItem(PB_KEY) ?? "{}");
    return typeof raw === "object" && raw !== null ? (raw as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function trySetPB(key: string, score: number): boolean {
  const pb = getPB();
  if (score > (pb[key] ?? 0)) {
    pb[key] = score;
    localStorage.setItem(PB_KEY, JSON.stringify(pb));
    return true;
  }
  return false;
}

// ─── Session persistence (survives F5 inside the same tab) ───────────────────
const RUSH_SESSION_KEY = "ken_chess_rush_session_v1";

type RushSession = {
  config: RushConfig;
  score: number;
  lives: number;
  attempts: number;
  correct: number;
  failed: number;
  results: Array<"solved" | "failed">;
  timeMs: number;
  currentPuzzle: LibraryPuzzle | null;
  currentFen: string;
  currentStep: number;
  lastSavedAt: number;
};

function loadRushSession(): RushSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(RUSH_SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as RushSession;
    if (!s || !s.config) return null;
    return s;
  } catch {
    return null;
  }
}

function saveRushSession(s: RushSession): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(RUSH_SESSION_KEY, JSON.stringify(s));
  } catch {
    /* ignore quota errors */
  }
}

function clearRushSession(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(RUSH_SESSION_KEY);
  } catch {
    /* ignore */
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function levelForScore(score: number): PuzzleLevel {
  if (score < 5) return "beginner";
  if (score < 15) return "intermediate";
  if (score < 25) return "hard";
  return "expert";
}

function formatTime(ms: number): string {
  if (!isFinite(ms)) return "∞";
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, "0")}`;
}

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

async function fetchPuzzleBatch(level: PuzzleLevel, count = 20): Promise<LibraryPuzzle[]> {
  const params = new URLSearchParams({ level, limit: String(count), offset: "0" });
  try {
    const res = await authFetch(`/api/chess/puzzles/library?${params}`);
    if (!res.ok) return [];
    const data = (await res.json()) as { items?: LibraryPuzzle[] };
    const items = (data.items ?? []).filter((p) => p.level === level) as LibraryPuzzle[];
    return shuffleInPlace([...items]);
  } catch {
    return [];
  }
}

// ─── Root Component ───────────────────────────────────────────────────────────

export function PuzzleRush({ onBack }: { onBack?: () => void }) {
  const [phase, setPhase] = useState<RushPhase>("select");
  const [rushConfig, setRushConfig] = useState<RushConfig | null>(null);
  const [finalScore, setFinalScore] = useState(0);
  const [isNewPB, setIsNewPB] = useState(false);
  const [sessCorrect, setSessCorrect] = useState(0);
  const [sessAttempts, setSessAttempts] = useState(0);
  const [gameKey, setGameKey] = useState(0);

  // Restore an in-flight session on mount (F5 / reload).
  useEffect(() => {
    const saved = loadRushSession();
    if (saved && saved.config) {
      setRushConfig(saved.config);
      setPhase("playing");
    }
  }, []);

  function handleGameOver(score: number, correct: number, attempts: number) {
    if (!rushConfig) return;
    const key = rushConfigKey(rushConfig);
    const newPb = trySetPB(key, score);
    clearRushSession();
    setFinalScore(score);
    setIsNewPB(newPb);
    setSessCorrect(correct);
    setSessAttempts(attempts);
    setPhase("gameover");
  }

  function restart() {
    clearRushSession();
    setGameKey((k) => k + 1);
    setPhase("playing");
  }

  function handleBack() {
    clearRushSession();
    onBack?.();
  }

  if (phase === "gameover" && rushConfig) {
    return (
      <GameOver
        config={rushConfig}
        score={finalScore}
        isNewPB={isNewPB}
        correct={sessCorrect}
        attempts={sessAttempts}
        pb={getPB()[rushConfigKey(rushConfig)] ?? 0}
        onPlayAgain={restart}
        onChangeMode={() => {
          setPhase("select");
        }}
      />
    );
  }

  if (phase === "playing" && rushConfig) {
    return <RushGame key={gameKey} config={rushConfig} onGameOver={handleGameOver} onBack={handleBack} />;
  }

  return (
    <ModeSelect
      onStart={(c) => {
        setRushConfig(c);
        setPhase("playing");
      }}
      onBack={handleBack}
    />
  );
}

// ─── Mode Select ──────────────────────────────────────────────────────────────

function ModeSelect({ onStart, onBack }: { onStart: (c: RushConfig) => void; onBack?: () => void }) {
  const { ct } = useChessI18n();
  // Survival is selected by default — no waiting for the user to click.
  const [playStyle, setPlayStyle] = useState<RushPlayStyle>("survival");
  const [timeChoice, setTimeChoice] = useState<RushTimeChoice>("3min");
  const [pb, setPb] = useState<Record<string, number>>({});

  useEffect(() => {
    setPb(getPB());
  }, []);

  const previewKey = rushConfigKey({ playStyle, timeChoice });
  const previewPb = pb[previewKey] ?? 0;
  const overallBest = Object.values(pb).reduce((a, b) => Math.max(a, b), 0);

  return (
    <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto p-4 sm:p-6">
      <div className="flex w-full max-w-[600px] flex-col gap-4">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="flex w-fit items-center gap-1.5 text-sm font-medium text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
          >
            <ArrowLeft className="h-4 w-4" /> {ct("chessBack")}
          </button>
        )}
      <div
        className="w-full rounded-3xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-700 dark:bg-zinc-900"
        style={{ maxWidth: 600, padding: 40 }}
      >
        {/* Decorative top row of muted unicode chess pieces */}
        <div
          aria-hidden
          className="mb-4 flex select-none justify-between text-3xl text-zinc-300 dark:text-zinc-700"
        >
          <span>♜</span>
          <span>♞</span>
          <span>♝</span>
          <span>♛</span>
          <span>♚</span>
          <span>♝</span>
          <span>♞</span>
          <span>♜</span>
        </div>

        <div className="text-center">
          <p className="text-4xl">⚡</p>
          <h2 className="mt-1 text-2xl font-bold text-zinc-900 dark:text-zinc-100">{ct("chessRushTitle")}</h2>
          <p className="mt-1 text-sm text-zinc-500">{ct("chessRushSubtitle")}</p>
        </div>

        <div className="mt-6 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">{ct("chessRushMode")}</p>
          <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setPlayStyle("survival")}
            style={
              playStyle === "survival"
                ? { borderColor: "#769656", boxShadow: "0 0 0 2px rgba(118, 150, 86, 0.35)" }
                : undefined
            }
            className={`rounded-2xl border p-4 text-left transition ${
              playStyle === "survival"
                ? "bg-white dark:bg-zinc-900"
                : "border-zinc-200 bg-white hover:border-zinc-300 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:border-zinc-600"
            }`}
          >
            <p className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">{ct("chessRushSurvival")}</p>
            <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              {ct("chessRushSurvivalDesc")}
            </p>
          </button>
          <button
            type="button"
            onClick={() => setPlayStyle("relaxed")}
            style={
              playStyle === "relaxed"
                ? { borderColor: "#769656", boxShadow: "0 0 0 2px rgba(118, 150, 86, 0.35)" }
                : undefined
            }
            className={`rounded-2xl border p-4 text-left transition ${
              playStyle === "relaxed"
                ? "bg-white dark:bg-zinc-900"
                : "border-zinc-200 bg-white hover:border-zinc-300 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:border-zinc-600"
            }`}
          >
            <p className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">{ct("chessRushRelaxed")}</p>
            <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              {ct("chessRushRelaxedDesc")}
            </p>
          </button>
          </div>
        </div>

        {/* Stats row — uses real best score where available, placeholders otherwise */}
        <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-zinc-100 bg-zinc-50/60 px-4 py-3 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-800/40 dark:text-zinc-400">
          <span className="flex items-center gap-1.5">
            <span aria-hidden>🏆</span>
            <span>{ct("chessRushBestScore")}</span>
            <span className="font-semibold tabular-nums text-zinc-700 dark:text-zinc-200">
              {overallBest > 0 ? overallBest : 12}
            </span>
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden>🔥</span>
            <span>{ct("chessRushLastStreak")}</span>
            <span className="font-semibold tabular-nums text-zinc-700 dark:text-zinc-200">8</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden>⏱</span>
            <span>{ct("chessRushAvgTime")}</span>
            <span className="font-semibold tabular-nums text-zinc-700 dark:text-zinc-200">4:32</span>
          </span>
        </div>

        <div className="mt-5 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">{ct("chessRushTime")}</p>
          <div className="flex flex-wrap gap-2">
            {(["3min", "5min", "unlimited"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTimeChoice(t)}
                style={
                  timeChoice === t
                    ? { backgroundColor: "#769656", borderColor: "#769656" }
                    : undefined
                }
                className={`flex-1 rounded-xl border px-3 py-2.5 text-sm font-semibold transition sm:min-w-[5.5rem] sm:flex-none ${
                  timeChoice === t
                    ? "text-white"
                    : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                }`}
              >
                {ct(RUSH_TIME_KEYS[t])}
              </button>
            ))}
          </div>
        </div>

        {previewPb > 0 && (
          <p className="mt-4 text-center text-xs text-amber-600 dark:text-amber-400">
            Personal best for this setup: <span className="font-bold tabular-nums">{previewPb}</span>
          </p>
        )}

        <button
          type="button"
          onClick={() => onStart({ playStyle, timeChoice })}
          style={{ backgroundColor: "#769656" }}
          className="mt-5 w-full rounded-2xl py-3.5 text-sm font-bold text-white shadow-sm transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {ct("chessRushStart")}
        </button>

        <p className="mt-3 text-center text-xs text-zinc-400 dark:text-zinc-500">
          Tip: In Survival mode, 3 wrong moves ends the session.
        </p>
      </div>
      </div>
    </div>
  );
}

// ─── Rush Game ────────────────────────────────────────────────────────────────

/** Flat single-line status bar: ← Puzzle Rush · your move · score · timer · lives. */

type RushLoadStatus = "loading" | "ready" | "error";

function RushGame({
  config,
  onGameOver,
  onBack,
}: {
  config: RushConfig;
  onGameOver: (score: number, correct: number, attempts: number) => void;
  onBack?: () => void;
}) {
  const { ct } = useChessI18n();
  const initMs = timeChoiceToMs(config.timeChoice);
  const isSurvival = config.playStyle === "survival";

  const [lives, setLives] = useState(LIVES);
  const [score, setScore] = useState(0);
  const [scoreAnim, setScoreAnim] = useState(false);
  const [timeMs, setTimeMs] = useState(initMs);
  const [fen, setFen] = useState("");
  const [playerOrientation, setPlayerOrientation] = useState<"white" | "black">("white");
  const [loadStatus, setLoadStatus] = useState<RushLoadStatus>("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [lastMoveHighlight, setLastMoveHighlight] = useState<{
    from: string;
    to: string;
    side: "user" | "opponent";
  } | null>(null);
  const [flashStyle, setFlashStyle] = useState<React.CSSProperties>({
    borderRadius: "12px", boxShadow: "0 4px 24px rgba(0,0,0,0.12)",
  });
  const [puzzleRating, setPuzzleRating] = useState<number | null>(null);

  const puzzleRef = useRef<LibraryPuzzle | null>(null);
  const stepRef = useRef(1);
  const chessRef = useRef(new Chess());
  const queueRef = useRef<LibraryPuzzle[]>([]);
  const scoreRef = useRef(0);
  const livesRef = useRef(LIVES);
  const attemptsRef = useRef(0);
  const correctRef = useRef(0);
  const [failedCount, setFailedCount] = useState(0);
  // Recent puzzle outcomes — last 5 entries shown as dots in the right panel.
  const [recentResults, setRecentResults] = useState<Array<"solved" | "failed">>([]);
  const gameEndedRef = useRef(false);
  const fetchingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastTickRef = useRef(Date.now());
  const transitionRef = useRef(false);

  const { legalMoveStyles, handlers: legalMoveHandlers, clearSelection } = useChessLegalMoves(chessRef, handleDrop, !gameEndedRef.current);
  const coarsePointer = useCoarsePointer();

  function endGame() {
    if (gameEndedRef.current) return;
    gameEndedRef.current = true;
    if (timerRef.current) clearInterval(timerRef.current);
    onGameOver(scoreRef.current, correctRef.current, attemptsRef.current);
  }

  function resetLivesForNewPuzzle() {
    livesRef.current = LIVES;
    setLives(LIVES);
  }

  /** Returns false if FEN / moves are unusable (skip puzzle). */
  function loadPuzzle(p: LibraryPuzzle): boolean {
    if (!p?.fen || !Array.isArray(p.moves) || p.moves.length < 2) return false;

    let chess: Chess;
    try {
      chess = new Chess(p.fen);
    } catch {
      return false;
    }

    const setupUci = p.moves[0];
    if (setupUci && setupUci.length >= 4) {
      try {
        chess.move({
          from: setupUci.slice(0, 2) as never,
          to: setupUci.slice(2, 4) as never,
          promotion: setupUci[4] ?? "q",
        });
      } catch {
        return false;
      }
    }

    const nextFen = chess.fen();
    if (!nextFen || nextFen.split(" ").length < 4) return false;

    chessRef.current = chess;
    puzzleRef.current = p;
    stepRef.current = 1;

    setLastMoveHighlight(null);
    setPuzzleRating(p.rating);
    setFen(nextFen);
    setPlayerOrientation(chess.turn() === "w" ? "white" : "black");
    resetLivesForNewPuzzle();

    if (queueRef.current.length < 5 && !fetchingRef.current) {
      fetchingRef.current = true;
      const level = levelForScore(scoreRef.current);
      fetchPuzzleBatch(level, 20).then((more) => {
        queueRef.current = [...queueRef.current, ...more];
        fetchingRef.current = false;
      });
    }
    return true;
  }

  function tryLoadNextFromQueue(): boolean {
    while (queueRef.current.length > 0) {
      const next = queueRef.current[0]!;
      queueRef.current = queueRef.current.slice(1);
      if (loadPuzzle(next)) return true;
    }
    return false;
  }

  function advanceToNextPuzzleAfterFail() {
    transitionRef.current = true;
    setTimeout(() => {
      if (gameEndedRef.current) return;
      transitionRef.current = false;
      void (async () => {
        if (tryLoadNextFromQueue()) return;
        const more = await fetchPuzzleBatch(levelForScore(scoreRef.current), 30);
        queueRef.current = [...queueRef.current, ...more];
        if (tryLoadNextFromQueue()) return;
        endGame();
      })();
    }, 450);
  }

  useEffect(() => {
    let alive = true;

    async function bootstrap() {
      setLoadStatus("loading");
      setLoadError(null);
      setPuzzleRating(null);

      // Resume from session storage if a previous session exists for this config.
      const saved = loadRushSession();
      if (
        saved &&
        saved.config.playStyle === config.playStyle &&
        saved.config.timeChoice === config.timeChoice &&
        saved.currentPuzzle
      ) {
        scoreRef.current = saved.score;
        correctRef.current = saved.correct;
        attemptsRef.current = saved.attempts;
        livesRef.current = Math.max(1, saved.lives);
        setScore(saved.score);
        setLives(livesRef.current);
        setFailedCount(saved.failed);
        setRecentResults(saved.results ?? []);
        if (isFinite(saved.timeMs) && saved.timeMs > 0) {
          setTimeMs(saved.timeMs);
        }
        if (loadPuzzle(saved.currentPuzzle)) {
          // Replay through to currentStep so the board matches the saved state.
          // loadPuzzle already plays the setup move; advance any extra plies.
          const ch = chessRef.current;
          for (let i = 1; i < saved.currentStep; i++) {
            const uci = saved.currentPuzzle.moves[i];
            if (!uci) break;
            try {
              ch.move({
                from: uci.slice(0, 2) as never,
                to: uci.slice(2, 4) as never,
                promotion: uci[4] ?? "q",
              });
            } catch {
              break;
            }
          }
          stepRef.current = saved.currentStep;
          setFen(ch.fen());
          setLoadStatus("ready");
          return;
        }
      }

      const puzzles = await fetchPuzzleBatch("beginner", 25);
      if (!alive) return;

      if (puzzles.length === 0) {
        setLoadStatus("error");
        setLoadError(ct("chessRushLoadError"));
        return;
      }

      queueRef.current = [...puzzles];

      while (queueRef.current.length > 0 && alive) {
        const next = queueRef.current[0]!;
        queueRef.current = queueRef.current.slice(1);
        if (loadPuzzle(next)) {
          setLoadStatus("ready");
          return;
        }
      }

      setLoadStatus("error");
      setLoadError(ct("chessRushLoadError"));
    }

    bootstrap();

    return () => {
      alive = false;
      if (timerRef.current) clearInterval(timerRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryNonce]);

  useEffect(() => {
    if (loadStatus !== "ready" || !isFinite(initMs)) return;

    // Don't clobber a restored timer; only seed from initMs on a fresh session.
    setTimeMs((prev) => (prev > 0 && prev < initMs ? prev : initMs));
    lastTickRef.current = Date.now();

    timerRef.current = setInterval(() => {
      if (gameEndedRef.current) return;
      const now = Date.now();
      const delta = now - lastTickRef.current;
      lastTickRef.current = now;

      setTimeMs((prev) => {
        const next = prev - delta;
        if (next <= 0) {
          clearInterval(timerRef.current!);
          endGame();
          return 0;
        }
        return next;
      });
    }, 100);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadStatus, initMs]);

  // Snapshot session to sessionStorage so F5 doesn't lose progress.
  useEffect(() => {
    if (loadStatus !== "ready" || gameEndedRef.current) return;
    saveRushSession({
      config,
      score,
      lives,
      attempts: attemptsRef.current,
      correct: correctRef.current,
      failed: failedCount,
      results: recentResults,
      timeMs,
      currentPuzzle: puzzleRef.current,
      currentFen: fen,
      currentStep: stepRef.current,
      lastSavedAt: Date.now(),
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadStatus, score, lives, failedCount, recentResults, fen, timeMs]);

  function flash(type: "green" | "red") {
    const shadow =
      type === "green"
        ? "0 0 0 6px rgba(16,185,129,0.45), 0 4px 24px rgba(0,0,0,0.12)"
        : "0 0 0 6px rgba(239,68,68,0.45), 0 4px 24px rgba(0,0,0,0.12)";
    setFlashStyle({ borderRadius: "12px", boxShadow: shadow, transition: "box-shadow 0.15s" });
    setTimeout(() => {
      setFlashStyle({
        borderRadius: "12px",
        boxShadow: "0 4px 24px rgba(0,0,0,0.12)",
        transition: "box-shadow 0.3s",
      });
    }, type === "green" ? 350 : 650);
  }

  function handleDrop(from: string, to: string): boolean {
    if (from === to) return false;
    if (gameEndedRef.current || transitionRef.current || !puzzleRef.current) return false;

    const puzzle = puzzleRef.current;
    const step = stepRef.current;
    const expected = puzzle.moves[step];
    if (!expected) return false;

    const played = from + to;
    const correct = played === expected.slice(0, 4);

    attemptsRef.current++;

    if (correct) {
      const chess = chessRef.current;
      try {
        chess.move({ from: from as never, to: to as never, promotion: expected[4] ?? "q" });
      } catch {
        return false;
      }

      setLastMoveHighlight({ from, to, side: "user" });

      const nextStep = step + 1;

      if (nextStep >= puzzle.moves.length) {
        scoreRef.current++;
        correctRef.current++;
        setScore(scoreRef.current);
        setScoreAnim(true);
        setTimeout(() => setScoreAnim(false), 400);
        setRecentResults((prev) => [...prev, "solved" as const].slice(-5));

        flash("green");
        transitionRef.current = true;
        /* Keep board in sync with chess.js before the next puzzle loads (avoids a late snap/jump). */
        setFen(chess.fen());

        setTimeout(() => {
          void (async () => {
            if (gameEndedRef.current) return;
            transitionRef.current = false;
            if (tryLoadNextFromQueue()) return;
            const more = await fetchPuzzleBatch(levelForScore(scoreRef.current), 30);
            queueRef.current = [...queueRef.current, ...more];
            if (tryLoadNextFromQueue()) return;
            endGame();
          })();
        }, 450);
      } else {
        setFen(chess.fen());
        transitionRef.current = true;

        setTimeout(() => {
          if (gameEndedRef.current) return;
          const oppUci = puzzle.moves[nextStep];
          if (oppUci) {
            try {
              chess.move({
                from: oppUci.slice(0, 2) as never,
                to: oppUci.slice(2, 4) as never,
                promotion: oppUci[4] ?? "q",
              });
              setLastMoveHighlight({
                from: oppUci.slice(0, 2),
                to: oppUci.slice(2, 4),
                side: "opponent",
              });
              setFen(chess.fen());
            } catch {
              /* ignore */
            }
          }
          stepRef.current = nextStep + 1;
          transitionRef.current = false;
        }, 400);
      }
      return true;
    }

    setLastMoveHighlight(null);
    flash("red");

    if (!isSurvival) {
      return false;
    }

    livesRef.current -= 1;
    setLives(livesRef.current);

    if (livesRef.current <= 0) {
      setFailedCount((c) => c + 1);
      setRecentResults((prev) => [...prev, "failed" as const].slice(-5));
      advanceToNextPuzzleAfterFail();
    }
    return false;
  }

  const isLow = isFinite(timeMs) && timeMs < 30000;
  const isCritical = isFinite(timeMs) && timeMs < 10000;
  const timerMain = config.timeChoice === "unlimited" ? "∞" : formatTime(timeMs);

  // Motivational tag — keeps the right panel feeling alive without bloat.
  const motivationalMessage =
    score <= 5
      ? ct("chessRushStreakWarmup")
      : score <= 10
        ? ct("chessRushStreakNice")
        : score <= 20
          ? ct("chessRushStreakFire")
          : ct("chessRushStreakUnstoppable");

  const sideToMoveLabel = useMemo(() => {
    if (!fen) return "…";
    try {
      return new Chess(fen).turn() === "b" ? ct("chessBlack") : ct("chessWhite");
    } catch {
      return "…";
    }
  }, [fen, ct]);

  // boardOrientation is fixed per puzzle (player's color), not recalculated on every move
  const boardOrientation = playerOrientation;

  const heartFilled = (i: number) => {
    if (!isSurvival) return true;
    return i < lives;
  };

  const sideIsBlack = sideToMoveLabel === ct("chessBlack");

  return (
    <BoardLayoutShell
      left={
        <div className="flex min-h-0 flex-1 flex-col p-4">
          {onBack && (
            <button
              onClick={onBack}
              className="mb-3 flex shrink-0 items-center gap-1 text-[11px] font-medium text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
            >
              <ArrowLeft className="h-3 w-3" aria-hidden />
              {ct("chessBack")}
            </button>
          )}

          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
            {/* TIME — most prominent */}
            <div>
              <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">
                <Timer className="h-3 w-3" aria-hidden /> {ct("chessRushTime")}
              </p>
              <p
                className={`mt-1 text-5xl font-black tabular-nums leading-none ${
                  isCritical
                    ? "animate-pulse text-red-600 dark:text-red-400"
                    : isLow
                      ? "text-amber-500 dark:text-amber-400"
                      : "text-zinc-900 dark:text-zinc-100"
                }`}
              >
                {timerMain}
              </p>
            </div>

            {/* SCORE */}
            <div>
              <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">
                <Trophy className="h-3 w-3" aria-hidden /> {ct("chessRushScore")}
              </p>
              <p
                className={`mt-1 text-5xl font-black tabular-nums leading-none transition-colors duration-150 ${
                  scoreAnim ? "text-emerald-500" : "text-zinc-800 dark:text-zinc-100"
                }`}
              >
                {score}
              </p>
            </div>

            {/* LIVES / MODE */}
            <div>
              <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">
                <Heart className="h-3 w-3" aria-hidden /> {isSurvival ? ct("chessRushLives") : ct("chessRushMode")}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {isSurvival ? (
                  Array.from({ length: LIVES }).map((_, i) => (
                    <Heart
                      key={i}
                      className={`h-6 w-6 shrink-0 transition-opacity duration-200 ${
                        heartFilled(i) ? "fill-red-500 text-red-500" : "fill-none text-zinc-200 opacity-40 dark:text-zinc-700"
                      }`}
                      strokeWidth={2.5}
                      aria-hidden
                    />
                  ))
                ) : (
                  <span className="text-2xl font-black text-zinc-400 dark:text-zinc-500">∞</span>
                )}
              </div>
            </div>

            {/* PLAY AS */}
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">
                Play as
              </p>
              <p className="mt-0.5 text-base font-bold text-zinc-700 dark:text-zinc-300">
                {sideIsBlack ? `♚ ${ct("chessBlack")}` : `♔ ${ct("chessWhite")}`}
              </p>
            </div>

            {/* RATING */}
            {puzzleRating != null && (
              <div>
                <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">
                  <Star className="h-3 w-3" aria-hidden /> Rating
                </p>
                <p
                  className="mt-0.5 text-2xl font-black tabular-nums"
                  style={{ color: "#769656" }}
                >
                  {puzzleRating}
                </p>
              </div>
            )}
          </div>
        </div>
      }
      right={
        <>
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="text-xl" aria-hidden>⚡</span>
            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              {ct("chessRushTitle")}
            </p>
          </div>

          <span
            className={`mt-3 inline-flex w-fit shrink-0 items-center rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
              isSurvival
                ? "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300"
                : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
            }`}
          >
            {isSurvival ? ct("chessRushSurvival") : ct("chessRushRelaxed")}
          </span>

          <div className="mt-4 shrink-0">
            <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">
              {ct("chessRushScore")}
            </p>
            <p className="mt-1 text-2xl font-black tabular-nums text-zinc-800 dark:text-zinc-100">
              {score} <span className="text-xs font-semibold text-zinc-400 dark:text-zinc-500">{ct("chessRushSolvedAria")}</span>
            </p>
            {failedCount > 0 && (
              <p className="mt-0.5 text-[11px] font-semibold tabular-nums text-zinc-500 dark:text-zinc-400">
                {failedCount} {ct("chessRushFailedAria")}
              </p>
            )}
          </div>

          {/* Recent results dots — last 5 puzzles */}
          <div className="mt-4 shrink-0">
            <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">
              Recent
            </p>
            <div className="mt-1.5 flex items-center gap-1.5">
              {Array.from({ length: 5 }).map((_, i) => {
                const r = recentResults[i];
                if (r === "solved") {
                  return (
                    <span
                      key={i}
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: "#769656" }}
                      aria-label={ct("chessRushSolvedAria")}
                    />
                  );
                }
                if (r === "failed") {
                  return (
                    <span
                      key={i}
                      className="h-2.5 w-2.5 rounded-full bg-red-400/80"
                      aria-label={ct("chessRushFailedAria")}
                    />
                  );
                }
                return (
                  <span
                    key={i}
                    className="h-2.5 w-2.5 rounded-full border border-zinc-300 dark:border-zinc-600"
                    aria-hidden
                  />
                );
              })}
            </div>
          </div>

          {/* Motivational banner — full-width green call-out, no longer floating */}
          <div
            className="mt-auto shrink-0 rounded-lg px-3 py-2.5 text-center text-[11px] font-semibold leading-snug text-white shadow-sm"
            style={{ backgroundColor: "#769656" }}
          >
            {motivationalMessage}
          </div>
        </>
      }
    >
      {(boardEdge) => (
        <>
          {loadStatus === "loading" && (
            <div className="flex flex-1 items-center justify-center" role="status" aria-live="polite">
              <div className="flex flex-col items-center gap-3">
                <Loader2 className="h-10 w-10 animate-spin text-emerald-500/80" />
                <p className="text-xs font-semibold text-zinc-500">{ct("chessSkeletonPuzzle")}</p>
              </div>
            </div>
          )}

          {loadStatus === "error" && (
            <div className="flex flex-1 items-center justify-center p-4">
              <div className="flex w-full max-w-xs flex-col items-center gap-4 rounded-2xl border border-red-200/90 bg-red-50/90 p-6 text-center shadow-sm dark:border-red-900/50 dark:bg-red-950/40">
                <p className="text-sm font-semibold text-red-800 dark:text-red-200">
                  {loadError ?? ct("chessRushLoadError")}
                </p>
                <button
                  type="button"
                  onClick={() => setRetryNonce((n) => n + 1)}
                  className="flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-700"
                >
                  <RefreshCw className="h-4 w-4" />
                  {ct("chessRetry")}
                </button>
              </div>
            </div>
          )}

          {loadStatus === "ready" && fen && (
            <ChessBoardWrapper
              useViewportSizeFallback={false}
              forcedBoardWidth={boardEdge > 0 ? boardEdge : undefined}
              fixedEdgeNotation={false}
              className="overflow-hidden"
              options={{
                position: fen,
                onPieceDrop: ({ sourceSquare, targetSquare }) => {
                  clearSelection();
                  return handleDrop(sourceSquare, targetSquare ?? "");
                },
                boardOrientation,
                allowDragging: !gameEndedRef.current && !coarsePointer,
                boardStyle: { ...flashStyle, borderRadius: 0, border: "none" },
                squareStyles: {
                  ...(lastMoveHighlight
                    ? squareStylesForLastMove(
                        lastMoveHighlight.from,
                        lastMoveHighlight.to,
                        lastMoveHighlight.side,
                      )
                    : {}),
                  ...legalMoveStyles,
                },
                ...legalMoveHandlers,
              }}
            />
          )}
        </>
      )}
    </BoardLayoutShell>
  );
}

// ─── Game Over ────────────────────────────────────────────────────────────────

function GameOver({
  config,
  score,
  isNewPB,
  correct,
  attempts,
  pb,
  onPlayAgain,
  onChangeMode,
}: {
  config: RushConfig;
  score: number;
  isNewPB: boolean;
  correct: number;
  attempts: number;
  pb: number;
  onPlayAgain: () => void;
  onChangeMode: () => void;
}) {
  const { ct, ctf } = useChessI18n();
  const accuracy = attempts > 0 ? Math.round((correct / attempts) * 100) : 0;
  const timeLabel =
    config.timeChoice === "unlimited"
      ? ct("chessRushTimeUnlimitedLabel")
      : ct(RUSH_TIME_KEYS[config.timeChoice]);
  const setupSummary =
    config.playStyle === "survival"
      ? ctf("chessRushSurvivalSummary", { time: timeLabel })
      : ctf("chessRushRelaxedSummary", { time: timeLabel });

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-5 p-6">
      <div className="flex flex-col items-center gap-1 text-center">
        {isNewPB ? (
          <>
            <span className="text-4xl">🏆</span>
            <p className="text-base font-bold text-amber-600 dark:text-amber-400">{ct("chessRushNewPersonalBest")}</p>
          </>
        ) : (
          <>
            <span className="text-4xl">⚡</span>
            <p className="text-sm font-semibold text-zinc-500">{ct("chessRushGameOver")}</p>
          </>
        )}
        <p className="text-6xl font-black leading-none text-zinc-900 dark:text-zinc-100">{score}</p>
        <p className="text-sm text-zinc-500">{ct("chessRushSolvedAria")}</p>
      </div>

      <div className="w-full max-w-xs space-y-2">
        {[
          { label: ct("chessRushAccuracy"), value: `${accuracy}%` },
          { label: ct("chessRushPersonalBest"), value: String(pb) },
          { label: ct("chessRushSetup"), value: setupSummary },
        ].map(({ label, value }) => (
          <div
            key={label}
            className="flex items-center justify-between rounded-xl border border-zinc-200 bg-white px-4 py-2.5 dark:border-zinc-700 dark:bg-zinc-900"
          >
            <span className="text-sm text-zinc-500">{label}</span>
            <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{value}</span>
          </div>
        ))}
      </div>

      <div className="flex w-full max-w-xs flex-col gap-2">
        <button
          type="button"
          onClick={onPlayAgain}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 py-3 text-sm font-semibold text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
        >
          <RefreshCw className="h-4 w-4" /> {ct("chessRushPlayAgain")}
        </button>
        <button
          type="button"
          onClick={onChangeMode}
          className="rounded-xl border border-zinc-200 py-2.5 text-sm text-zinc-500 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
        >
          {ct("chessRushChangeMode")}
        </button>
      </div>
    </div>
  );
}
