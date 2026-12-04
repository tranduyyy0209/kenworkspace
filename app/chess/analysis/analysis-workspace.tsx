"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type TouchEvent,
} from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  FlipVertical2,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Swords,
  Target,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  chessSoundKindForSan,
  isChessSoundMuted,
  playChessMoveSound,
  setChessSoundMuted,
} from "@/lib/chess/move-sound";
import { Chess } from "chess.js";

import { ChessBoardWrapper } from "@/components/chess/ChessBoardWrapper";
import {
  SidebarTitle,
} from "@/components/chess/board-workspace";
import {
  ClassificationBadge,
  CLASSIFICATION_STYLES,
} from "@/components/chess/analysis/ClassificationBadge";
import { EvaluationBar } from "@/components/chess/analysis/EvaluationBar";
import { ChessComLoader } from "@/components/chess/analysis/ChessComLoader";
import PieceColour from "@/lib/chess/analysis/wintrchess/constants/PieceColour";
import {
  clearAnalysis,
  loadAnalysis,
  saveAnalysis,
  stripParents,
} from "@/lib/chess/analysis/persistence";
import { authFetch } from "@/lib/auth-context";
import type { ChessComGame } from "@/lib/chess/analysis/chess-com";
import { DEFAULT_CHESS_COM_USERNAME, markChessGameSynced } from "@/lib/chess/game-puzzle-auto-sync";
import { CHESS_PUZZLE_PROGRESS_EVENT } from "@/lib/chess/game-puzzle-nav";

import { parsePgnToStateTree } from "@/lib/chess/analysis/pgn-to-tree";
import { createGameEvaluator } from "@/lib/chess/analysis/evaluate";
import { getGameAnalysis } from "@/lib/chess/analysis/wintrchess/report";
import { incrementChessAnalysisCounter } from "@/components/daily-tasks/daily-tasks-auto-detect";
import { getGameAccuracy } from "@/lib/chess/analysis/wintrchess/accuracy";
import { loadOpenings } from "@/lib/chess/analysis/wintrchess/utils/opening";
import {
  getNodeChain,
  type StateTreeNode,
} from "@/lib/chess/analysis/wintrchess/types/StateTreeNode";
import {
  getTopEngineLine,
  type EngineLine,
  type EngineMove,
} from "@/lib/chess/analysis/wintrchess/types/EngineLine";
import { STARTING_FEN } from "@/lib/chess/analysis/wintrchess/constants/pieces";
import type { Evaluation } from "@/lib/chess/analysis/wintrchess/types/Evaluation";
import { Classification } from "@/lib/chess/analysis/wintrchess/constants/Classification";
import { useChessI18n } from "@/hooks/use-chess-i18n";
import type { ChessTranslationKey } from "@/lib/chess/chess-i18n";

const DEFAULT_DEPTH = 14;

/** Stable min-height for the tab panel below the board — avoids layout jump when switching Moves ↔ Analysis or after analyze runs. */
const MOBILE_ANALYSIS_TAB_PANEL_MIN_HEIGHT = "min(42vh, 320px)";

/** Move list: bounded scroll region so long games stay in one block (sidebar + mobile). */
const MOVE_LIST_SCROLL_MAX_H =
  "max-h-[min(42vh,320px)] min-h-0 overflow-y-auto [-ms-overflow-style:none] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-zinc-300/80 dark:[&::-webkit-scrollbar-thumb]:bg-zinc-600";

/** Recursively clear `engineLines` and analysis-derived fields so we don't
 *  show stale eval/accuracy without a fresh Stockfish run. */
function stripEngineLines(node: StateTreeNode): StateTreeNode {
  return {
    ...node,
    state: {
      ...node.state,
      engineLines: [],
      classification: undefined,
      accuracy: undefined,
      opening: undefined,
    },
    children: node.children.map(stripEngineLines),
  };
}

interface AnalysisStats {
  /** White player accuracy 0-100. */
  white: number;
  /** Black player accuracy 0-100. */
  black: number;
}

interface PlayerInfo {
  whiteName: string;
  blackName: string;
  whiteElo?: string;
  blackElo?: string;
}

const DEFAULT_PLAYERS: PlayerInfo = { whiteName: "White", blackName: "Black" };

/** Cheap regex extraction so we can show real names *before* analysis runs.
 *  Chess.js parses PGN headers but is async-imported; this avoids needing to
 *  await an import on the synchronous `loadPgnString` path. */
function extractPgnHeaders(pgn: string): PlayerInfo {
  const get = (key: string) => {
    const m = pgn.match(new RegExp(`\\[${key}\\s+"([^"]*)"\\]`));
    return m?.[1];
  };
  return {
    whiteName: get("White") || "White",
    blackName: get("Black") || "Black",
    whiteElo: get("WhiteElo"),
    blackElo: get("BlackElo"),
  };
}

export default function AnalysisWorkspace() {
  const { ct } = useChessI18n();
  const [pgn, setPgn] = useState("");
  const [rootNode, setRootNode] = useState<StateTreeNode | null>(null);
  const [initialFen, setInitialFen] = useState<string>(STARTING_FEN);
  const [selectedNodeId, setSelectedNodeId] = useState<string>("");
  const [analyzing, setAnalyzing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<AnalysisStats | null>(null);
  const [players, setPlayers] = useState<PlayerInfo>(DEFAULT_PLAYERS);
  const [analyzed, setAnalyzed] = useState(false);
  const [orientation, setOrientation] = useState<"white" | "black">("white");
  const [extractedCount, setExtractedCount] = useState<number | null>(null);
  const [extractedGameId, setExtractedGameId] = useState<string | null>(null);

  // Game metadata set when user picks from ChessComLoader (used for extract).
  const gameMetaRef = useRef<{
    gameUrl: string;
    whiteName: string;
    blackName: string;
    chessUsername: string;
  } | null>(null);

  const cancellerRef = useRef<(() => void) | null>(null);

  // ── Load openings DB once (used for "Theory" classification) ─────────────
  useEffect(() => {
    loadOpenings().catch(() => {
      /* okay if it fails — classification just skips THEORY */
    });
  }, []);

  // ── Restore last loaded GAME (not analysis) on first mount ──────────────
  // We deliberately do NOT restore `stats` or `analyzed` so the user always
  // sees an explicit "Analyze" run that hits the engine. We also strip any
  // cached `engineLines` from the restored tree to avoid masking a missing
  // Stockfish run with stale evaluations.
  useEffect(() => {
    const persisted = loadAnalysis();
    if (!persisted) return;

    const stripped = stripEngineLines(persisted.rootNode);
    setPgn(persisted.pgn);
    setRootNode(stripped);
    setInitialFen(persisted.initialFen);
    setSelectedNodeId(persisted.selectedNodeId || stripped.id);
    setPlayers(extractPgnHeaders(persisted.pgn));
    setStats(null);
    setAnalyzed(false);
  }, []);

  // ── Derived: chain + selected node ───────────────────────────────────────
  const chain = useMemo(
    () => (rootNode ? getNodeChain(rootNode) : []),
    [rootNode],
  );

  const selectedIndex = useMemo(() => {
    if (!chain.length) return -1;
    return Math.max(
      0,
      chain.findIndex((n) => n.id === selectedNodeId),
    );
  }, [chain, selectedNodeId]);

  const selectedNode = chain[selectedIndex] ?? null;

  // ── Move sounds (like chess.com): forward plays the move just made, back plays the move undone ──
  const [soundOn, setSoundOn] = useState(true);
  useEffect(() => {
    setSoundOn(!isChessSoundMuted());
  }, []);
  const lastPly = useRef<{ root: StateTreeNode | null; index: number }>({ root: null, index: -1 });
  useEffect(() => {
    const prev = lastPly.current;
    lastPly.current = { root: rootNode, index: selectedIndex };
    // New game loaded (or first render): no sound.
    if (prev.root !== rootNode || prev.index < 0 || selectedIndex < 0 || prev.index === selectedIndex) return;
    const moved = selectedIndex > prev.index ? chain[selectedIndex] : chain[prev.index];
    const san = moved?.state.move?.san;
    if (san) void playChessMoveSound(chessSoundKindForSan(san));
  }, [rootNode, chain, selectedIndex]);
  const toggleSound = () => {
    setSoundOn((on) => {
      setChessSoundMuted(on);
      return !on;
    });
  };

  // ── Keyboard navigation ──────────────────────────────────────────────────
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!chain.length) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "TEXTAREA" || target.tagName === "INPUT")
      )
        return;

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setSelectedNodeId(
          chain[Math.max(0, selectedIndex - 1)]?.id ?? selectedNodeId,
        );
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setSelectedNodeId(
          chain[Math.min(chain.length - 1, selectedIndex + 1)]?.id ??
            selectedNodeId,
        );
      } else if (e.key === "Home") {
        e.preventDefault();
        setSelectedNodeId(chain[0]?.id ?? selectedNodeId);
      } else if (e.key === "End") {
        e.preventDefault();
        setSelectedNodeId(chain.at(-1)?.id ?? selectedNodeId);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [chain, selectedIndex, selectedNodeId]);

  // ── Load PGN ─────────────────────────────────────────────────────────────
  const loadPgnString = useCallback((source: string) => {
      setError(null);
      setStats(null);
      setAnalyzed(false);
      setExtractedCount(null);
      setExtractedGameId(null);
      try {
        const parsed = parsePgnToStateTree(source);
        if (parsed.moveCount === 0) {
          setError(ct("chessAnalysisNoMoves"));
          return;
        }
        setRootNode(parsed.rootNode);
        setInitialFen(parsed.initialFen);
        setSelectedNodeId(parsed.rootNode.id);
        setPlayers(extractPgnHeaders(source));
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setError(`Could not parse PGN: ${message}`);
      }
  }, [ct]);

  const loadGame = useCallback((game: ChessComGame, chessUsername: string) => {
    gameMetaRef.current = {
      gameUrl: game.url?.trim() ?? "",
      whiteName: game.whiteName,
      blackName: game.blackName,
      chessUsername,
    };
    loadPgnString(game.pgn);
  }, [loadPgnString]);

  // ── Run analysis ─────────────────────────────────────────────────────────
  async function analyze() {
    if (!rootNode || analyzing) return;
    setAnalyzing(true);
    setProgress(0);
    setError(null);
    setAnalyzed(false);

    try {
      // Make sure openings DB is ready before classify runs.
      try {
        await loadOpenings();
      } catch {
        // ignore
      }

      const evaluator = createGameEvaluator(rootNode, initialFen, {
        depth: DEFAULT_DEPTH,
        multiPv: 2,
        onProgress: setProgress,
      });
      cancellerRef.current = evaluator.cancel;

      await evaluator.evaluate();

      // Now classify + compute accuracy
      getGameAnalysis(rootNode);

      // Force re-render with cloned root reference so `chain`/MoveList recompute.
      setRootNode({ ...rootNode });

      const acc = getGameAccuracy(rootNode);
      const nextStats: AnalysisStats = { white: acc.white, black: acc.black };
      setStats(nextStats);
      setAnalyzed(true);
      incrementChessAnalysisCounter();

      // Persist for next visit.
      saveAnalysis({
        pgn,
        initialFen,
        rootNode,
        selectedNodeId,
        stats: { ...nextStats, ...players },
        analyzed: true,
      });

      // Push blunders/mistakes to "From my games" when a Chess.com game was loaded.
      const meta = gameMetaRef.current;
      if (meta) {
        try {
          const res = await authFetch("/api/chess/game-puzzles/extract", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              pgn,
              initialFen,
              rootNode: stripParents(rootNode),
              sourceUrl: meta.gameUrl || null,
              whiteName: meta.whiteName,
              blackName: meta.blackName,
              chessUsername: meta.chessUsername,
            }),
          });
          if (res.ok) {
            const out = (await res.json()) as { inserted?: number; extracted?: number; gameId?: string };
            const count = out.inserted ?? 0;
            setExtractedCount(count);
            if (out.gameId) setExtractedGameId(out.gameId);
            markChessGameSynced(meta.gameUrl, pgn);
            if (typeof window !== "undefined") {
              window.dispatchEvent(new CustomEvent(CHESS_PUZZLE_PROGRESS_EVENT));
            }
          }
        } catch {
          // extract failure is non-fatal
        }
      }

    } catch (err) {
      if (err !== "abort") {
        const message = err instanceof Error ? err.message : String(err);
        setError(`Analysis failed: ${message}`);
      }
    } finally {
      setAnalyzing(false);
      cancellerRef.current = null;
    }
  }

  function cancelAnalysis() {
    cancellerRef.current?.();
    cancellerRef.current = null;
    setAnalyzing(false);
  }

  function reset() {
    cancelAnalysis();
    setRootNode(null);
    setSelectedNodeId("");
    setStats(null);
    setAnalyzed(false);
    setProgress(0);
    setError(null);
    setPgn("");
    setExtractedCount(null);
    setExtractedGameId(null);
    gameMetaRef.current = null;
    clearAnalysis();
  }

  // ── Board props ──────────────────────────────────────────────────────────
  const boardFen = selectedNode?.state.fen ?? initialFen;
  const topLine =
    selectedNode && getTopEngineLine(selectedNode.state.engineLines || []);
  const boardEvaluation: Evaluation | null = topLine?.evaluation ?? null;

  const moveSquares: Record<string, React.CSSProperties> = useMemo(() => {
    if (!selectedNode?.state.move) return {};
    const uci = selectedNode.state.move.uci;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const cls = selectedNode.state.classification;
    const color = cls
      ? CLASSIFICATION_STYLES[cls].squareColor
      : "rgba(255, 217, 102, 0.45)";
    return {
      [from]: { background: color },
      [to]: { background: color },
    };
  }, [selectedNode]);

  /** Destination square + classification for the board overlay badge. */
  const moveBadge = useMemo<{
    square: string;
    classification: Classification;
  } | null>(() => {
    if (!selectedNode?.state.move) return null;
    const cls = selectedNode.state.classification;
    if (!cls || !BOARD_BADGE_CLASSES.has(cls)) return null;
    return {
      square: selectedNode.state.move.uci.slice(2, 4),
      classification: cls,
    };
  }, [selectedNode]);

  /** First move of the engine's top line at the current position — the best
   *  continuation. Returned as { uci, san, evaluation } so the panel + board
   *  arrow stay in sync. */
  const bestNext = useMemo<{
    uci: string;
    san: string;
    evaluation: Evaluation;
  } | null>(() => {
    const line = topLine as EngineLine | undefined;
    const head = line?.moves?.[0];
    if (!line || !head) return null;
    return { uci: head.uci, san: head.san, evaluation: line.evaluation };
  }, [topLine]);

  const arrows = useMemo(() => {
    if (!bestNext) return [];
    return [
      {
        startSquare: bestNext.uci.slice(0, 2),
        endSquare: bestNext.uci.slice(2, 4),
        // Amber/orange (Lichess convention for engine suggestion). Played-move
        // highlights use the classification colour palette — keeping these
        // distinct stops users from misreading the engine arrow as a played move.
        color: "rgba(245, 158, 11, 0.9)",
      },
    ];
  }, [bestNext]);

  return (
    <div className="flex min-h-0 min-w-0 w-full flex-1 flex-col">
      <AnalysisShell
        hasGame={!!rootNode}
        fen={boardFen}
        evaluation={boardEvaluation}
        squareStyles={moveSquares}
        arrows={arrows}
        badge={moveBadge}
        players={players}
        analyzed={analyzed}
        analyzing={analyzing}
        progress={progress}
        error={error}
        extractedCount={extractedCount}
        extractedGameId={extractedGameId}
        onLoadPgn={(p) => {
          setPgn(p);
          loadPgnString(p);
        }}
        onPickGame={loadGame}
        onAnalyze={analyze}
        onCancel={cancelAnalysis}
        onReset={reset}
        selectedNode={selectedNode}
        chain={chain}
        selectedIndex={selectedIndex}
        stats={stats}
        onSelectIndex={(i) => {
          const n = chain[i];
          if (n) setSelectedNodeId(n.id);
        }}
        onSelectNodeId={setSelectedNodeId}
        orientation={orientation}
        onFlipBoard={() =>
          setOrientation((o) => (o === "white" ? "black" : "white"))
        }
        soundOn={soundOn}
        onToggleSound={toggleSound}
      />
    </div>
  );
}

// ─── Sub-components ─────────────────────────────────────────────────────────

/** Single-line player chip: filled circle (piece colour) + username + ELO.
 *  Rendered touching the board top/bottom edges so [opponent + board + user]
 *  reads as one grouped unit. */
function PlayerLabel({
  name,
  elo,
  colour,
  compact,
}: {
  name: string;
  elo?: string;
  colour: "white" | "black";
  /** Tighter rows on phones — more vertical space for the board. */
  compact?: boolean;
}) {
  const isWhite = colour === "white";
  if (compact) {
    return (
      <div className="flex min-w-0 items-center gap-1.5 py-0.5 text-[11px]">
        <span
          aria-hidden
          className="inline-block h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-zinc-300 dark:ring-zinc-600"
          style={{ background: isWhite ? "#f8fafc" : "#0a0a0a" }}
        />
        <span className="min-w-0 truncate font-semibold text-zinc-800 dark:text-zinc-100">
          {name}
        </span>
        {elo ? (
          <span className="shrink-0 rounded bg-zinc-100 px-1 py-px font-mono text-[9px] font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
            {elo}
          </span>
        ) : null}
      </div>
    );
  }
  // Outer gap-2 keeps the colour-dot snug against the username (it reads
  // as a single unit). Inner ml-3 gives the rating badge real breathing
  // room from the username so it doesn't look pasted on.
  return (
    <div className="flex items-center gap-2 py-1.5 text-sm">
      <span
        aria-hidden
        className="inline-block h-3 w-3 shrink-0 rounded-full ring-1 ring-zinc-300 dark:ring-zinc-600"
        style={{ background: isWhite ? "#f8fafc" : "#0a0a0a" }}
      />
      <span className="font-semibold text-zinc-800 dark:text-zinc-100">
        {name}
      </span>
      {elo ? (
        <span className="ml-3 rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
          {elo}
        </span>
      ) : null}
    </div>
  );
}

/** Format a centipawn / mate Evaluation as a compact "+0.4" / "M3" string. */
function formatEval(ev: Evaluation | null | undefined): string | null {
  if (!ev) return null;
  if (ev.type === "mate") {
    if (ev.value === 0) return "M";
    return `${ev.value > 0 ? "+M" : "-M"}${Math.abs(ev.value)}`;
  }
  const cp = (ev.value ?? 0) / 100;
  if (Math.abs(cp) < 0.05) return "0.0";
  return `${cp > 0 ? "+" : ""}${cp.toFixed(1)}`;
}

/** chess.com-style "Game Review", fully engine-driven — no LLM, no network
 *  call, no token cost. "Best" replays the engine's top line for the current
 *  position; "Explain" replays the actual line vs. the best alternative so
 *  the user SEES the consequence on the board instead of reading prose. */
const MISTAKE_CLASSIFICATIONS = new Set<Classification>([
  Classification.INACCURACY,
  Classification.MISTAKE,
  Classification.BLUNDER,
]);

interface LinePlayback {
  fens: string[];
  sans: string[];
  ucis: string[];
}

/** Replay a sequence of engine moves (UCI) from `startFen`, up to `maxPlies`.
 *  Every resulting position comes from chess.js actually making the move —
 *  nothing here is invented or hardcoded. */
function replayMoves(
  startFen: string,
  moves: EngineMove[],
  maxPlies: number,
): LinePlayback {
  const game = new Chess(startFen);
  const fens: string[] = [];
  const sans: string[] = [];
  const ucis: string[] = [];
  for (const mv of moves.slice(0, maxPlies)) {
    const from = mv.uci.slice(0, 2);
    const to = mv.uci.slice(2, 4);
    const promotion = mv.uci.length > 4 ? mv.uci.slice(4) : undefined;
    let result;
    try {
      result = game.move({ from, to, promotion });
    } catch {
      break;
    }
    if (!result) break;
    fens.push(game.fen());
    sans.push(result.san);
    ucis.push(mv.uci);
  }
  return { fens, sans, ucis };
}

interface BestLinePreview extends LinePlayback {
  nodeId: string;
  step: number;
}

/** "Best" feature: replay the engine's top line for the current position so
 *  the user can preview "what should have happened" a few moves deep. */
function buildBestLinePreview(
  nodeId: string,
  startFen: string,
  moves: EngineMove[],
  maxPlies = 6,
): BestLinePreview | null {
  const playback = replayMoves(startFen, moves, maxPlies);
  if (!playback.fens.length) return null;
  return { nodeId, ...playback, step: 0 };
}

// ─── Explain: deterministic, rule-based verdict (NO AI) ─────────────────────

const PIECE_VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const PIECE_NAME_KEY: Record<string, ChessTranslationKey> = {
  p: "chessPiecePawn",
  n: "chessPieceKnight",
  b: "chessPieceBishop",
  r: "chessPieceRook",
  q: "chessPieceQueen",
};

function pieceCounts(fen: string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const ch of fen.split(" ")[0] ?? "") {
    if (/[pnbrq]/i.test(ch)) counts[ch] = (counts[ch] ?? 0) + 1;
  }
  return counts;
}

/** White's material value minus Black's, from a real FEN (no estimation). */
function materialValueWhiteMinusBlack(fen: string): number {
  let total = 0;
  for (const ch of fen.split(" ")[0] ?? "") {
    const lower = ch.toLowerCase();
    const value = PIECE_VALUE[lower];
    if (value) total += ch === lower ? -value : value;
  }
  return total;
}

/** The piece that best explains a real net material swing between two FENs.
 *  Checks the NET value change first (so a symmetric trade — e.g. bishop for
 *  bishop — correctly returns null instead of misreporting one side's loss),
 *  then attributes it to whichever piece type the losing side actually shed
 *  the most value in. */
function biggestMaterialLoss(
  baselineFen: string,
  finalFen: string,
): { losingSide: "w" | "b"; pieceKey: ChessTranslationKey; pawns: number } | null {
  const swing =
    materialValueWhiteMinusBlack(finalFen) - materialValueWhiteMinusBlack(baselineFen);
  if (Math.abs(swing) < 2) return null; // even trade or no real change

  const losingSide: "w" | "b" = swing > 0 ? "b" : "w";
  const base = pieceCounts(baselineFen);
  const fin = pieceCounts(finalFen);
  const letters = losingSide === "w" ? ["Q", "R", "B", "N", "P"] : ["q", "r", "b", "n", "p"];
  let bestLetter: string | null = null;
  let bestValue = 0;
  for (const letter of letters) {
    const lost = (base[letter] ?? 0) - (fin[letter] ?? 0); // positive = lost some of this piece
    const value = PIECE_VALUE[letter.toLowerCase()] * lost;
    if (value > bestValue) {
      bestValue = value;
      bestLetter = letter;
    }
  }
  if (!bestLetter) return null;
  return {
    losingSide,
    pieceKey: PIECE_NAME_KEY[bestLetter.toLowerCase()],
    pawns: Math.abs(swing),
  };
}

type LineVerdict =
  | { kind: "mate"; winner: "w" | "b" }
  | { kind: "material"; winner: "w" | "b"; pieceKey: ChessTranslationKey }
  | { kind: "decisive" | "edge"; winner: "w" | "b"; evalText: string }
  | { kind: "equal"; evalText: string }
  | { kind: "unknown" };

/** Deterministic, rule-based read of how a variation ends: checkmate →
 *  material swing → decisive/edge eval → roughly equal → unknown (no data).
 *  Every branch is backed by a real chess.js position or a real engine
 *  evaluation; nothing is generated or guessed.
 *
 *  `finalEval` is already White's-POV (engine.ts normalizes every score at
 *  the source: `if (this.position.includes(" b ")) evaluationScore = -evaluationScore`)
 *  so it's used as-is — no further perspective flip here. */
function computeLineVerdict(
  baselineFen: string,
  finalFen: string,
  finalEval: Evaluation | null | undefined,
): LineVerdict {
  const board = new Chess(finalFen);
  if (board.isCheckmate()) {
    // Side to move at the final position is the one who got mated.
    return { kind: "mate", winner: board.turn() === "w" ? "b" : "w" };
  }
  const loss = biggestMaterialLoss(baselineFen, finalFen);
  if (loss) {
    return {
      kind: "material",
      winner: loss.losingSide === "w" ? "b" : "w",
      pieceKey: loss.pieceKey,
    };
  }
  const whiteEval = finalEval ?? null;
  if (!whiteEval) return { kind: "unknown" };
  if (whiteEval.type === "mate") {
    return { kind: "mate", winner: whiteEval.value > 0 ? "w" : "b" };
  }
  const evalText = formatEval(whiteEval) ?? "0.0";
  const cp = Math.abs(whiteEval.value);
  if (cp >= 300) {
    return { kind: "decisive", winner: whiteEval.value > 0 ? "w" : "b", evalText };
  }
  if (cp >= 100) {
    return { kind: "edge", winner: whiteEval.value > 0 ? "w" : "b", evalText };
  }
  return { kind: "equal", evalText };
}

interface ExplainLineData extends LinePlayback {
  titleKey: ChessTranslationKey;
  /** The engine's own evaluation for this line (already White's-POV — see
   *  engine.ts), used for the deterministic end-of-line verdict. */
  verdictEval: Evaluation | null | undefined;
}

interface ExplainState {
  nodeId: string;
  baselineFen: string;
  lines: ExplainLineData[];
  activeLine: number;
  step: number;
  playing: boolean;
}

/** "Bd5 is excellent" headline with move number + player + eval. Hosts the
 *  chess.com-style Explain / Best / Next review controls for the move. */
function MoveTitleCard({
  selectedNode,
  moveNumber,
  selectedIndex,
  chainLength,
  onSelectIndex,
  preview,
  onShowBestLine,
  onStepPreview,
  onClosePreview,
  explain,
  onStartExplain,
  onSetExplainLine,
  onStepExplain,
  onToggleExplainAutoPlay,
  onCloseExplain,
}: {
  selectedNode: StateTreeNode | null;
  moveNumber: number;
  selectedIndex: number;
  chainLength: number;
  onSelectIndex: (i: number) => void;
  preview: BestLinePreview | null;
  onShowBestLine: (nodeId: string, startFen: string, moves: EngineMove[]) => void;
  onStepPreview: (delta: number) => void;
  onClosePreview: () => void;
  explain: ExplainState | null;
  onStartExplain: (nodeId: string, baselineFen: string, lines: ExplainLineData[]) => void;
  onSetExplainLine: (lineIndex: number) => void;
  onStepExplain: (delta: number) => void;
  onToggleExplainAutoPlay: () => void;
  onCloseExplain: () => void;
}) {
  const { ct, ctf } = useChessI18n();
  if (!selectedNode?.state.move) {
    return null;
  }
  const cls = selectedNode.state.classification;
  const playedSan = selectedNode.state.move.san;
  const parent = selectedNode.parent;
  const parentTop = getTopEngineLine(parent?.state.engineLines || []);
  const bestSan = parentTop?.moves[0]?.san;
  const isBest = bestSan != null && playedSan === bestSan;
  const opening = selectedNode.state.opening;
  const sideLabel =
    selectedNode.state.moveColour === PieceColour.WHITE
      ? ct("chessAnalysisWhite")
      : ct("chessAnalysisBlack");
  const isWhite = selectedNode.state.moveColour === PieceColour.WHITE;
  const topLine = getTopEngineLine(selectedNode.state.engineLines || []);
  const evalText = formatEval(topLine?.evaluation);

  // Eval before/after the move. engine.ts normalizes every score to White's
  // POV at the source, so both are used as-is — no extra sign flip.
  const evalBefore = parentTop?.evaluation ?? null;
  const evalAfter = topLine?.evaluation ?? null;
  const evalBeforeText = formatEval(evalBefore);
  const evalAfterText = formatEval(evalAfter);

  // Next/Prev — same stepping the move list and keyboard arrows use.
  const canPrev = selectedIndex > 0;
  const canNext = selectedIndex < chainLength - 1;

  // Eyebrow: "Move 12 · ● White · +0.4"
  const Eyebrow = (
    <div className="flex items-center justify-between gap-1.5">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
        <span>{ctf("chessAnalysisMoveNumber", { n: moveNumber })}</span>
        <span aria-hidden>·</span>
        <span className="flex items-center gap-1">
          <span
            aria-hidden
            className="inline-block h-2 w-2 rounded-full ring-1 ring-zinc-300 dark:ring-zinc-600"
            style={{ background: isWhite ? "#f8fafc" : "#0a0a0a" }}
          />
          {sideLabel}
        </span>
        {evalText ? (
          <>
            <span aria-hidden>·</span>
            <span className="font-mono normal-case tracking-normal">
              {evalText}
            </span>
          </>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          onClick={() => onSelectIndex(selectedIndex - 1)}
          disabled={!canPrev}
          title={ct("chessReviewPrev")}
          aria-label={ct("chessReviewPrev")}
          className="rounded-md p-1.5 text-zinc-500 transition hover:bg-zinc-200/70 active:scale-95 disabled:pointer-events-none disabled:opacity-30 dark:text-zinc-400 dark:hover:bg-zinc-700"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => onSelectIndex(selectedIndex + 1)}
          disabled={!canNext}
          title={ct("chessReviewNext")}
          aria-label={ct("chessReviewNext")}
          className="flex items-center gap-0.5 rounded px-1 py-1 text-[10px] font-semibold uppercase tracking-wide text-zinc-500 transition hover:bg-zinc-200/70 disabled:opacity-30 dark:text-zinc-400 dark:hover:bg-zinc-700"
        >
          {ct("chessReviewNext")}
          <ChevronRight className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>
    </div>
  );

  if (!cls) {
    // No classification yet (e.g. analysis still computing for this ply).
    return (
      <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-700 dark:bg-zinc-800/40">
        {Eyebrow}
        <h3 className="mt-1 font-mono text-base font-semibold text-zinc-700 dark:text-zinc-200">
          {playedSan}
        </h3>
        {opening ? (
          <p className="mt-1 text-xs italic text-zinc-500 dark:text-zinc-400">
            {opening}
          </p>
        ) : null}
      </div>
    );
  }

  const style = CLASSIFICATION_STYLES[cls];
  const Icon = style.icon;
  const canShowBest = !isBest && !!parent && !!parentTop?.moves?.length;
  const canExplain = !!parent && !!parentTop?.moves?.length;
  const isPreviewActive = preview?.nodeId === selectedNode.id;
  const isExplainActive = explain?.nodeId === selectedNode.id;

  function handleExplainClick() {
    if (!parent || !parentTop?.moves?.length) return;
    const bestMoves = parentTop.moves;
    const lines: ExplainLineData[] = [];
    if (isBest) {
      // Already the engine's top choice — one line showing why it's strong.
      const cont = replayMoves(parent.state.fen, bestMoves, 6);
      if (cont.fens.length) {
        lines.push({
          titleKey: "chessReviewLineContinuation",
          ...cont,
          verdictEval: parentTop.evaluation,
        });
      }
    } else {
      // Line A: what actually happens if the played move stands, using the
      // engine's own read of the resulting position (the opponent's best reply
      // and onward) — this is the "why it's a mistake" demonstration.
      const actualMoves: EngineMove[] = [
        { san: playedSan, uci: selectedNode!.state.move!.uci },
        ...(topLine?.moves ?? []),
      ];
      const lineA = replayMoves(parent.state.fen, actualMoves, 6);
      if (lineA.fens.length) {
        lines.push({
          titleKey: "chessReviewLineActual",
          ...lineA,
          verdictEval: topLine?.evaluation,
        });
      }
      // Line B: the engine's best alternative and its own continuation.
      const lineB = replayMoves(parent.state.fen, bestMoves, 6);
      if (lineB.fens.length) {
        lines.push({
          titleKey: "chessReviewLineBest",
          ...lineB,
          verdictEval: parentTop.evaluation,
        });
      }
    }
    if (!lines.length) return;
    onStartExplain(selectedNode!.id, parent.state.fen, lines);
  }

  const activeExplainLine =
    isExplainActive && explain ? explain.lines[explain.activeLine] : null;
  const explainVerdict =
    isExplainActive && explain && activeExplainLine
      ? computeLineVerdict(
          explain.baselineFen,
          activeExplainLine.fens[activeExplainLine.fens.length - 1],
          activeExplainLine.verdictEval,
        )
      : null;

  return (
    <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-700 dark:bg-zinc-800/40">
      {Eyebrow}
      <div className="mt-1.5 flex items-center gap-2">
        <span
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
          style={{ background: style.solid }}
        >
          <Icon className="h-3.5 w-3.5 text-white" aria-hidden />
        </span>
        <h3
          className="text-base font-semibold leading-tight"
          style={{ color: style.solid }}
        >
          <span className="font-mono">{playedSan}</span> is{" "}
          {style.label.toLowerCase()}
        </h3>
      </div>

      {evalBeforeText || evalAfterText ? (
        <p className="mt-1 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
          {evalBeforeText ?? "—"} → {evalAfterText ?? "—"}
        </p>
      ) : null}

      {isExplainActive && explain && activeExplainLine ? (
        <div className="mt-2 rounded-md border border-sky-200 bg-sky-50/70 p-2 dark:border-sky-900 dark:bg-sky-950/25">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-300">
              {ct("chessReviewExplain")}
            </p>
            <button
              type="button"
              onClick={onCloseExplain}
              className="-m-1 rounded px-1 py-1 text-[11px] font-medium text-zinc-500 transition hover:bg-zinc-200/60 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-700/60 dark:hover:text-zinc-200"
            >
              {ct("chessReviewExitExplain")}
            </button>
          </div>

          {explain.lines.length > 1 ? (
            <div className="mt-1.5 flex gap-1">
              {explain.lines.map((line, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => onSetExplainLine(i)}
                  className={
                    i === explain.activeLine
                      ? "rounded-full bg-sky-600 px-2 py-0.5 text-[10px] font-semibold text-white"
                      : "rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:bg-sky-900/50 dark:text-sky-300"
                  }
                >
                  {ct(line.titleKey)}
                </button>
              ))}
            </div>
          ) : null}

          <p className="mt-1.5 font-mono text-sm leading-relaxed text-zinc-700 dark:text-zinc-200">
            {activeExplainLine.sans.map((san, i) => (
              <span
                key={i}
                className={
                  i === explain.step
                    ? "rounded bg-sky-200/70 px-0.5 font-bold text-sky-900 dark:bg-sky-900/60 dark:text-sky-200"
                    : undefined
                }
              >
                {san}
                {i < activeExplainLine.sans.length - 1 ? " " : ""}
              </span>
            ))}
          </p>

          <div className="mt-1.5 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => onStepExplain(-1)}
              disabled={explain.step === 0}
              title={ct("chessReviewPrev")}
              className="rounded-md p-1.5 text-zinc-500 transition hover:bg-zinc-200/70 active:scale-95 disabled:pointer-events-none disabled:opacity-30 dark:text-zinc-400 dark:hover:bg-zinc-700"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={onToggleExplainAutoPlay}
              title={explain.playing ? ct("chessReviewStop") : ct("chessReviewAutoPlay")}
              className="rounded-md p-1.5 text-sky-700 transition hover:bg-sky-200/70 active:scale-95 dark:text-sky-300 dark:hover:bg-sky-900/40"
            >
              {explain.playing ? (
                <Pause className="h-4 w-4" aria-hidden />
              ) : (
                <Play className="h-4 w-4" aria-hidden />
              )}
            </button>
            <span className="text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
              {explain.step + 1}/{activeExplainLine.sans.length}
            </span>
            <button
              type="button"
              onClick={() => onStepExplain(1)}
              disabled={explain.step === activeExplainLine.sans.length - 1}
              title={ct("chessReviewNext")}
              className="rounded-md p-1.5 text-zinc-500 transition hover:bg-zinc-200/70 active:scale-95 disabled:pointer-events-none disabled:opacity-30 dark:text-zinc-400 dark:hover:bg-zinc-700"
            >
              <ChevronRight className="h-4 w-4" aria-hidden />
            </button>
          </div>

          {explainVerdict ? (
            <p className="mt-1.5 border-t border-sky-200/60 pt-1.5 text-[11px] font-medium text-zinc-600 dark:border-sky-900/50 dark:text-zinc-300">
              {renderLineVerdict(explainVerdict, ct, ctf)}
            </p>
          ) : null}
        </div>
      ) : isPreviewActive && preview ? (
        <div className="mt-2 rounded-md border border-emerald-200 bg-emerald-50/70 p-2 dark:border-emerald-900 dark:bg-emerald-950/25">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
              {ct("chessReviewBestLinePreview")}
            </p>
            <button
              type="button"
              onClick={onClosePreview}
              className="-m-1 rounded px-1 py-1 text-[11px] font-medium text-zinc-500 transition hover:bg-zinc-200/60 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-700/60 dark:hover:text-zinc-200"
            >
              {ct("chessReviewBackToMove")}
            </button>
          </div>
          <p className="mt-1 font-mono text-sm leading-relaxed text-zinc-700 dark:text-zinc-200">
            {preview.sans.map((san, i) => (
              <span
                key={i}
                className={
                  i === preview.step
                    ? "rounded bg-emerald-200/70 px-0.5 font-bold text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-200"
                    : undefined
                }
              >
                {san}
                {i < preview.sans.length - 1 ? " " : ""}
              </span>
            ))}
          </p>
          <div className="mt-1.5 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onStepPreview(-1)}
              disabled={preview.step === 0}
              className="rounded-md p-1.5 text-zinc-500 transition hover:bg-zinc-200/70 active:scale-95 disabled:pointer-events-none disabled:opacity-30 dark:text-zinc-400 dark:hover:bg-zinc-700"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </button>
            <span className="text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
              {preview.step + 1}/{preview.sans.length}
            </span>
            <button
              type="button"
              onClick={() => onStepPreview(1)}
              disabled={preview.step === preview.sans.length - 1}
              className="rounded-md p-1.5 text-zinc-500 transition hover:bg-zinc-200/70 active:scale-95 disabled:pointer-events-none disabled:opacity-30 dark:text-zinc-400 dark:hover:bg-zinc-700"
            >
              <ChevronRight className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>
      ) : (
        <>
          {!isBest && bestSan ? (
            <p className="mt-1.5 text-xs text-zinc-600 dark:text-zinc-300">
              {ctf("chessReviewBestWas", { move: bestSan })}
            </p>
          ) : null}

          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExplainClick}
              disabled={!canExplain}
              title={!canExplain ? ct("chessReviewNoEngineData") : undefined}
              className="inline-flex min-h-[2rem] items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-700 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" aria-hidden />
              {ct("chessReviewExplain")}
            </button>
            {canShowBest ? (
              <button
                type="button"
                onClick={() =>
                  parent &&
                  parentTop &&
                  onShowBestLine(selectedNode!.id, parent.state.fen, parentTop.moves)
                }
                className="inline-flex min-h-[2rem] items-center gap-1.5 rounded-lg border border-emerald-600 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50 active:scale-[0.97] dark:text-emerald-300 dark:hover:bg-emerald-950/40"
              >
                <Target className="h-3.5 w-3.5" aria-hidden />
                {ct("chessReviewShowBest")}
              </button>
            ) : null}
          </div>
          {!canExplain ? (
            <p className="mt-1 text-[11px] text-zinc-400 dark:text-zinc-500">
              {ct("chessReviewNoEngineData")}
            </p>
          ) : null}
        </>
      )}

      {opening ? (
        <p className="mt-1.5 text-xs italic text-zinc-500 dark:text-zinc-400">
          {opening}
        </p>
      ) : null}
    </div>
  );
}

/** Render a deterministic, engine-backed verdict — no AI text, just the
 *  concrete fact the rule matched (checkmate / material / eval magnitude). */
function renderLineVerdict(
  verdict: LineVerdict,
  ct: (k: ChessTranslationKey) => string,
  ctf: (k: ChessTranslationKey, params: Record<string, string | number>) => string,
): string {
  const sideName = (side: "w" | "b") =>
    side === "w" ? ct("chessAnalysisWhite") : ct("chessAnalysisBlack");
  switch (verdict.kind) {
    case "mate":
      return ctf("chessReviewResultMate", { side: sideName(verdict.winner) });
    case "material":
      return ctf("chessReviewResultMaterial", {
        side: sideName(verdict.winner),
        piece: ct(verdict.pieceKey),
      });
    case "decisive":
      return ctf("chessReviewResultDecisive", {
        side: sideName(verdict.winner),
        eval: verdict.evalText,
      });
    case "edge":
      return ctf("chessReviewResultEdge", {
        side: sideName(verdict.winner),
        eval: verdict.evalText,
      });
    case "equal":
      return ctf("chessReviewResultEqual", { eval: verdict.evalText });
    case "unknown":
    default:
      return ct("chessReviewResultUnknown");
  }
}

/** Move list — paired (white, black) rows down the right pane. Lichess-
 *  style compact layout: each row is `[ply-num] [white SAN + cls icon]
 *  [black SAN + cls icon]`. Active move highlighted; mistakes/blunders/
 *  inaccuracies get their classification icon inline so the user can
 *  spot trouble spots while scrolling.
 *
 *  Scrolling is the panel's own `overflow-y-auto`; on selection change we
 *  scrollIntoView the active button so it stays visible while
 *  arrow-keying through long games. */

/** Up to `maxRows` full-move rows ending at the row that contains ply `selectedIndex`; pads backward when near the start so the panel stays visually full. */
function sliceRowsAroundSelection(
  rows: { num: number; white?: StateTreeNode; black?: StateTreeNode }[],
  selectedIndex: number,
  maxRows: number,
): { num: number; white?: StateTreeNode; black?: StateTreeNode }[] {
  if (rows.length === 0) return rows;
  if (selectedIndex <= 0) {
    return rows.slice(0, Math.min(maxRows, rows.length));
  }
  const rowNum = Math.ceil(selectedIndex / 2);
  let startRow = Math.max(1, rowNum - maxRows + 1);
  const endRow = rowNum;
  while (endRow - startRow + 1 < maxRows && startRow > 1) {
    startRow -= 1;
  }
  return rows.filter((r) => r.num >= startRow && r.num <= endRow);
}

function MoveList({
  chain,
  selectedNodeId,
  onSelect,
  listClassName,
  compact,
  selectedIndex,
  selectionWindowRows,
}: {
  chain: StateTreeNode[];
  selectedNodeId: string;
  onSelect: (id: string) => void;
  /** Override scroll container (e.g. mobile max-height panel with hidden scrollbar). */
  listClassName?: string;
  /** Denser rows for mobile Moves tab under the headline card. */
  compact?: boolean;
  /** Ply index into `chain` (workspace selection). Used with `selectionWindowRows`. */
  selectedIndex?: number;
  /** Show only this many full-move rows around `selectedIndex` (mobile “recent moves” strip). */
  selectionWindowRows?: number;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  // Pair plies into (white, black) rows. chain[0] is the root (no move),
  // chain[1] = ply 1 (white), chain[2] = ply 2 (black), and so on.
  const rows: { num: number; white?: StateTreeNode; black?: StateTreeNode }[] =
    [];
  for (let i = 1; i < chain.length; i += 2) {
    rows.push({
      num: Math.floor((i - 1) / 2) + 1,
      white: chain[i],
      black: chain[i + 1],
    });
  }

  const visibleRows =
    selectionWindowRows != null && typeof selectedIndex === "number"
      ? sliceRowsAroundSelection(rows, selectedIndex, selectionWindowRows)
      : rows;

  // Auto-scroll the active row into view on selection change. `nearest`
  // doesn't jolt the scroll position when the active move is already
  // visible — only nudges when it would otherwise leave the panel.
  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    const el = root.querySelector<HTMLElement>(
      `[data-node-id="${selectedNodeId}"]`,
    );
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedNodeId]);

  if (chain.length <= 1) {
    return (
      <p className="px-3 py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
        Load a game to see its moves here.
      </p>
    );
  }

  return (
    <div
      ref={containerRef}
      className={
        listClassName ??
        "min-h-0 flex-1 overflow-y-auto [-ms-overflow-style:none] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-zinc-300/80 dark:[&::-webkit-scrollbar-thumb]:bg-zinc-600"
      }
    >
      {selectionWindowRows != null ? (
        <header className="shrink-0 border-b border-zinc-100 px-2 py-1.5 dark:border-zinc-800">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
            <span className="tabular-nums text-zinc-600 dark:text-zinc-400">
              {rows.length}
            </span>{" "}
            moves · Recent
          </p>
        </header>
      ) : null}
      <ol
        className={
          selectionWindowRows != null
            ? "flex min-h-0 flex-1 flex-col justify-start divide-y divide-zinc-100 dark:divide-zinc-800"
            : "divide-y divide-zinc-100 dark:divide-zinc-800"
        }
      >
        {visibleRows.map((r) => (
          <li
            key={r.num}
            className={
              compact
                ? "grid grid-cols-[1.85rem_1fr_1fr] items-center gap-0.5 px-1 py-0.5 text-xs"
                : "grid grid-cols-[2.25rem_1fr_1fr] items-center gap-1 px-2 py-1 text-sm"
            }
          >
            <span className="text-right font-mono text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              {r.num}.
            </span>
            <MoveCell
              node={r.white}
              active={selectedNodeId === r.white?.id}
              onSelect={onSelect}
              compact={compact}
            />
            <MoveCell
              node={r.black}
              active={selectedNodeId === r.black?.id}
              onSelect={onSelect}
              compact={compact}
            />
          </li>
        ))}
      </ol>
    </div>
  );
}

function MoveCell({
  node,
  active,
  onSelect,
  compact,
}: {
  node?: StateTreeNode;
  active: boolean;
  onSelect: (id: string) => void;
  compact?: boolean;
}) {
  if (!node?.state.move) {
    return <span className="px-1 text-zinc-300 dark:text-zinc-700">—</span>;
  }
  const cls = node.state.classification;
  const style = cls ? CLASSIFICATION_STYLES[cls] : null;
  const Icon = style?.icon;
  return (
    <button
      type="button"
      data-node-id={node.id}
      onClick={() => onSelect(node.id)}
      className={`flex items-center rounded-r border-l-[3px] text-left font-mono transition ${
        compact ? "gap-0.5 px-1 py-px text-[11px]" : "gap-1 px-1.5 py-0.5 text-[12px]"
      } ${
        active
          ? "border-l-emerald-500 bg-emerald-50 font-semibold text-emerald-900 dark:bg-emerald-900/30 dark:text-emerald-100"
          : "border-l-transparent text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
      }`}
    >
      <span className="truncate">{node.state.move.san}</span>
      {style && Icon ? (
        <Icon
          className={`shrink-0 ${compact ? "h-2.5 w-2.5" : "h-3 w-3"}`}
          style={{ color: style.solid }}
          aria-label={style.label}
        />
      ) : null}
    </button>
  );
}

/** Eval graph: white area on top, black on bottom, classification dots on the
 *  curve, vertical emerald marker for the current ply. Click anywhere to seek. */
function EvalGraph({
  chain,
  selectedIndex,
  onSelect,
}: {
  chain: StateTreeNode[];
  selectedIndex: number;
  onSelect: (i: number) => void;
}) {
  const { ct } = useChessI18n();
  const data = useMemo(() => {
    return chain.map((node) => {
      const top = getTopEngineLine(node.state.engineLines || []);
      const ev = top?.evaluation;
      let val = 0;
      if (ev) {
        if (ev.type === "mate") val = ev.value > 0 ? 10 : -10;
        else val = Math.max(-10, Math.min(10, (ev.value ?? 0) / 100));
      }
      return { val, classification: node.state.classification };
    });
  }, [chain]);

  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (data.length < 2) return null;

  const W = 100;
  const H = 28;
  const xAt = (i: number) => (i / (data.length - 1)) * W;
  const yAt = (v: number) => H / 2 - (v / 10) * (H / 2);

  // White area: trace from top-left, follow eval curve, close at top-right.
  const curve = data.map((d, i) => `L ${xAt(i)},${yAt(d.val)}`).join(" ");
  const whitePath = `M 0,0 L 0,${yAt(data[0].val)} ${curve} L ${W},0 Z`;

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const i = Math.round((x / rect.width) * (data.length - 1));
    onSelect(Math.max(0, Math.min(data.length - 1, i)));
  };

  // Eval at the currently selected ply (used for the floating axis label).
  const currentEval =
    selectedIndex >= 0 && selectedIndex < data.length
      ? data[selectedIndex].val
      : null;

  // X-axis ticks: every 10 plies (≈5 fullmoves). Skip the first/last to
  // avoid clobbering the side labels.
  const xTicks: { i: number; ply: number }[] = [];
  for (let p = 10; p < data.length - 5; p += 10) {
    xTicks.push({ i: p, ply: p });
  }

  // Hover state for the tooltip + crosshair. We track ply index so the
  // tooltip text can read the same data array we plotted from. Falls
  // back to the active selection when the user isn't hovering.
  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const i = Math.round((x / rect.width) * (data.length - 1));
    setHoverIdx(Math.max(0, Math.min(data.length - 1, i)));
  };
  const tooltipIdx =
    hoverIdx ??
    (selectedIndex >= 0 && selectedIndex < data.length ? selectedIndex : null);
  const tooltipPly = tooltipIdx != null ? tooltipIdx : null;
  const tooltipEval = tooltipIdx != null ? data[tooltipIdx].val : null;

  return (
    <div
      onClick={handleClick}
      onMouseMove={handleMove}
      onMouseLeave={() => setHoverIdx(null)}
      className="cursor-pointer overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-700"
      role="img"
      aria-label={ct("chessAnalysisEvalGraph")}
    >
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="block h-24 w-full"
        >
          <rect width={W} height={H} fill="#18181b" />
          <path d={whitePath} fill="#f4f4f5" />
          {/* Mid-line at eval = 0 */}
          <line
            x1={0}
            y1={H / 2}
            x2={W}
            y2={H / 2}
            stroke="#71717a"
            strokeWidth={0.15}
            strokeDasharray="0.5 0.5"
            opacity={0.6}
          />
          {/* Quarter-lines at ±5 cp (half eval scale) — gives the eye a
               reference for "winning by a lot" vs "winning by a little" */}
          <line
            x1={0}
            y1={H / 4}
            x2={W}
            y2={H / 4}
            stroke="#71717a"
            strokeWidth={0.08}
            opacity={0.4}
          />
          <line
            x1={0}
            y1={(H * 3) / 4}
            x2={W}
            y2={(H * 3) / 4}
            stroke="#71717a"
            strokeWidth={0.08}
            opacity={0.4}
          />
          {/* X-axis tick marks every 10 plies */}
          {xTicks.map(({ i }) => (
            <line
              key={`xt-${i}`}
              x1={xAt(i)}
              y1={H - 1.5}
              x2={xAt(i)}
              y2={H}
              stroke="#71717a"
              strokeWidth={0.15}
              opacity={0.5}
            />
          ))}
          {data.map((d, i) => {
            if (!d.classification) return null;
            const style = CLASSIFICATION_STYLES[d.classification];
            return (
              <circle
                key={i}
                cx={xAt(i)}
                cy={yAt(d.val)}
                r={0.7}
                fill={style.solid}
              />
            );
          })}
          {selectedIndex >= 0 && selectedIndex < data.length ? (
            <line
              x1={xAt(selectedIndex)}
              y1={0}
              x2={xAt(selectedIndex)}
              y2={H}
              stroke="#10b981"
              strokeWidth={0.25}
            />
          ) : null}
          {/* Hover crosshair (slightly thinner than active marker so it's
               distinguishable from the selected ply). */}
          {hoverIdx != null && hoverIdx !== selectedIndex ? (
            <line
              x1={xAt(hoverIdx)}
              y1={0}
              x2={xAt(hoverIdx)}
              y2={H}
              stroke="#a3a3a3"
              strokeWidth={0.18}
              strokeDasharray="0.4 0.4"
            />
          ) : null}
        </svg>
        {/* Y-axis labels — implicit scale at top (+5), middle (0), bottom (-5).
            Positioned absolutely so the SVG viewBox can stay simple. */}
        <span className="pointer-events-none absolute left-1.5 top-0.5 font-mono text-[8px] text-zinc-500">
          +5
        </span>
        <span className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 font-mono text-[8px] text-zinc-500">
          0
        </span>
        <span className="pointer-events-none absolute bottom-0.5 left-1.5 font-mono text-[8px] text-zinc-500">
          −5
        </span>
        {/* Side labels — anchored bottom-right so they don't clobber the
            tooltip pill at the top-right. */}
        <span className="pointer-events-none absolute right-1 bottom-0.5 text-[8px] font-semibold uppercase tracking-wider text-zinc-500">
          ply
        </span>
        {/* Tooltip / current eval pill — top-right. Reads hover state when
            hovering, falls back to the selected ply otherwise so the
            display always answers "what eval is shown right now". */}
        {tooltipPly != null && tooltipEval != null ? (
          <span className="pointer-events-none absolute right-1 top-1 rounded bg-emerald-600/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
            #{tooltipPly} {tooltipEval > 0 ? "+" : ""}
            {tooltipEval.toFixed(1)}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** Two-tile accuracies card: white tile (light) for white, black tile (dark)
 *  for black. Each tile shows the player's name beneath the percentage so the
 *  reader doesn't have to deduce which side is which from the tile colour. */
function AccuracyTiles({
  whiteAccuracy,
  blackAccuracy,
  whiteName,
  blackName,
}: {
  whiteAccuracy?: number;
  blackAccuracy?: number;
  whiteName: string;
  blackName: string;
}) {
  const { ct } = useChessI18n();
  const fmt = (v?: number) => {
    if (v === undefined || !Number.isFinite(v)) return "—";
    return `${v.toFixed(1)}%`;
  };
  return (
    <div className="overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-700">
      <header className="border-b border-zinc-200 bg-zinc-50 px-3 py-1.5 text-center text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800/40 dark:text-zinc-400">
        {ct("chessAnalysisAccuracy")}
      </header>
      <div className="grid grid-cols-2">
        <div className="bg-white px-2 py-2.5 text-center text-zinc-900">
          <div className="text-2xl font-bold tabular-nums leading-none">
            {fmt(whiteAccuracy)}
          </div>
          <div
            className="mt-1 truncate text-[10px] font-medium text-zinc-500"
            title={whiteName}
          >
            {whiteName}
          </div>
        </div>
        <div className="bg-zinc-900 px-2 py-2.5 text-center text-zinc-50">
          <div className="text-2xl font-bold tabular-nums leading-none">
            {fmt(blackAccuracy)}
          </div>
          <div
            className="mt-1 truncate text-[10px] font-medium text-zinc-400"
            title={blackName}
          >
            {blackName}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Width reserved by the eval bar to the left of the board (desktop). */
const EVAL_BAR_RESERVE = 28;
/** Narrow eval bar on phones — keep in sync with `EvaluationBar` `size="slim"` (`w-1.5` = 6px). */
const EVAL_BAR_RESERVE_MOBILE = 6;
/** Legacy: bottom nav is `position: fixed`, so we do not subtract extra px from board height (that
 *  only shrank the square vs screen width and left gutters). Scroll area uses `pb-*` for the bar. */
const MOBILE_BOARD_EDGE_PAD = 0;
// ─── Shell layout constants (mirroring `components/chess/board-layout-shell`)
const SHELL_LEFT_W = 230;
// 360 px (was 280) — at 280 the per-classification labels in the stats
// panel were getting clipped on the left ("illiant", "itical", "st",
// "cellent", "ay") because the label column collapsed below its content
// width. 360 gives Inaccuracy + Mistake + Blunder + every shorter label
// full breathing room and also lets the move list show longer SANs
// (Bxf7+, cxd4+, etc.) without truncating.
const SHELL_RIGHT_W = 380;
const SHELL_BOARD_PAD = 16;
// Tightened iteratively (720 → 600 → 520) so at default browser zoom on a
// typical 1280–1440 wide viewport the card sits centered with a visible
// gray gutter on each side, matching how the puzzle page looks. Larger
// caps make the card stretch wide enough that the rounded border drifts
// off-canvas and the layout feels uncontained.
const SHELL_BOARD_MAX = 520;
const SHELL_BOARD_MIN = 220;
/** Cap so the card doesn't span an ultrawide monitor edge-to-edge. The
 *  cap is sized so that, at maximum, the board still hits SHELL_BOARD_MAX
 *  (520) after subtracting LEFT_W + RIGHT_W + EVAL_RESERVE + 2*PAD. Bumped
 *  from 1060 → 1200 alongside the RIGHT_W widen so the board doesn't
 *  shrink to compensate. */
const SHELL_COMBO_MAX = 1200;
/** Classifications that get an icon overlay on the destination square —
 *  every one, chess.com style, so each played move is labelled on the board. */
const BOARD_BADGE_CLASSES: Set<Classification> = new Set(
  Object.values(Classification),
);

/** Horizontal swipe on the board row: left → next ply, right → previous (mobile). */
function useSwipeStep({
  enabled,
  chainLen,
  selectedIndex,
  onSelectIndex,
}: {
  enabled: boolean;
  chainLen: number;
  selectedIndex: number;
  onSelectIndex: (i: number) => void;
}) {
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const selectedRef = useRef(selectedIndex);
  const onSelectRef = useRef(onSelectIndex);
  useEffect(() => {
    selectedRef.current = selectedIndex;
  }, [selectedIndex]);
  useEffect(() => {
    onSelectRef.current = onSelectIndex;
  }, [onSelectIndex]);

  const onTouchStart = useCallback(
    (e: TouchEvent) => {
      if (!enabled || chainLen < 2) return;
      const t = e.touches[0];
      if (!t) return;
      startRef.current = { x: t.clientX, y: t.clientY };
    },
    [enabled, chainLen],
  );

  const onTouchEnd = useCallback(
    (e: TouchEvent) => {
      if (!enabled || chainLen < 2 || !startRef.current) return;
      const t = e.changedTouches[0];
      if (!t) return;
      const dx = t.clientX - startRef.current.x;
      const dy = t.clientY - startRef.current.y;
      startRef.current = null;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);
      const threshold = 52;
      if (absDx < threshold || absDx < absDy * 1.15) return;
      const last = chainLen - 1;
      const i = selectedRef.current;
      if (dx < 0) onSelectRef.current(Math.min(last, i + 1));
      else onSelectRef.current(Math.max(0, i - 1));
    },
    [enabled, chainLen],
  );

  const onTouchCancel = useCallback(() => {
    startRef.current = null;
  }, []);

  return { onTouchStart, onTouchEnd, onTouchCancel };
}

/** Fixed bottom bar — compact row: Back | prev / index / next | Change game. */
function MobileMoveNav({
  chainLen,
  selectedIndex,
  onSelectIndex,
  onReset,
  analyzing,
}: {
  chainLen: number;
  selectedIndex: number;
  onSelectIndex: (i: number) => void;
  onReset: () => void;
  analyzing: boolean;
}) {
  const { ct } = useChessI18n();
  const last = Math.max(0, chainLen - 1);
  const hasSteps = chainLen > 1;
  const atStart = selectedIndex <= 0;
  const atEnd = selectedIndex >= last;

  return (
    <div
      className="fixed bottom-0 left-0 right-0 z-[100] rounded-t-xl border border-b-0 border-zinc-300/90 bg-white/95 pt-2 shadow-[0_-6px_20px_rgba(15,23,42,0.1)] backdrop-blur-md dark:border-zinc-600 dark:bg-zinc-950/95 dark:shadow-[0_-6px_22px_rgba(0,0,0,0.45)] pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))] pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]"
    >
      <div className="mx-auto flex w-full max-w-lg items-center gap-2">
        <Link
          href="/chess"
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-xl bg-zinc-200/80 px-3 py-2 text-zinc-900 transition hover:bg-zinc-300/90 active:scale-[0.98] dark:bg-zinc-700 dark:text-zinc-50 dark:hover:bg-zinc-600"
          aria-label="Back to chess hub"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" strokeWidth={2.5} aria-hidden />
          <span className="text-[11px] font-semibold leading-none">{ct("chessBack")}</span>
        </Link>

        <div className="flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2">
          {hasSteps ? (
            <>
              <button
                type="button"
                aria-label="Previous move in game"
                disabled={atStart}
                onClick={() => onSelectIndex(Math.max(0, selectedIndex - 1))}
                className="inline-flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-full border border-zinc-200/90 bg-zinc-100 text-zinc-800 shadow-sm transition enabled:active:scale-[0.96] enabled:hover:bg-zinc-200 disabled:pointer-events-none disabled:opacity-35 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-50 dark:enabled:hover:bg-zinc-700"
              >
                <ChevronLeft className="h-6 w-6" strokeWidth={2.5} aria-hidden />
              </button>
              <p className="min-w-[3.25rem] shrink-0 px-1 text-center text-[12px] font-bold tabular-nums leading-none text-zinc-900 dark:text-zinc-50">
                {selectedIndex <= 0 ? "Start" : `${selectedIndex}/${last}`}
              </p>
              <button
                type="button"
                aria-label="Next move in game"
                disabled={atEnd}
                onClick={() => onSelectIndex(Math.min(last, selectedIndex + 1))}
                className="inline-flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-full border border-emerald-600/90 bg-emerald-600 text-white shadow-sm transition enabled:active:scale-[0.96] enabled:hover:bg-emerald-700 disabled:pointer-events-none disabled:opacity-35 dark:border-emerald-500 dark:bg-emerald-600 dark:enabled:hover:bg-emerald-500"
              >
                <ChevronRight className="h-6 w-6" strokeWidth={2.5} aria-hidden />
              </button>
            </>
          ) : (
            <p className="text-[12px] font-semibold leading-none text-zinc-500 dark:text-zinc-400">
              Start
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={onReset}
          disabled={analyzing}
          title="Load a different game"
          aria-label="Change game"
          className="inline-flex min-h-11 max-w-[46%] shrink-0 touch-manipulation items-center gap-1.5 rounded-lg border border-zinc-200/90 bg-zinc-50 px-3 py-2 text-zinc-800 shadow-sm transition enabled:active:scale-[0.98] enabled:hover:bg-zinc-100 disabled:pointer-events-none disabled:opacity-40 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100 dark:enabled:hover:bg-zinc-700 min-[380px]:gap-2 min-[380px]:px-3.5"
        >
          <RotateCcw className="h-3.5 w-3.5 shrink-0 opacity-90" aria-hidden />
          <span className="truncate text-[10px] font-semibold leading-none min-[380px]:text-[11px]">
            Change game
          </span>
        </button>
      </div>
    </div>
  );
}

/** Three-column flush card: LEFT aside (Coach / pre-analyze) | CENTER (player
 *  chip → eval bar+board → player chip → nav) | RIGHT aside (graph, accuracies,
 *  classification). Same visual structure as `BoardLayoutShell` used by the
 *  puzzle/opening-trainer pages so analysis reads as part of the same family. */
function AnalysisShell({
  hasGame,
  fen,
  evaluation,
  squareStyles,
  arrows,
  badge,
  players,
  analyzed,
  analyzing,
  progress,
  error,
  extractedCount,
  extractedGameId,
  onLoadPgn,
  onPickGame,
  onAnalyze,
  onCancel,
  onReset,
  selectedNode,
  chain,
  selectedIndex,
  stats,
  onSelectIndex,
  onSelectNodeId,
  orientation,
  onFlipBoard,
  soundOn,
  onToggleSound,
}: {
  hasGame: boolean;
  fen: string;
  evaluation: Evaluation | null;
  squareStyles: Record<string, React.CSSProperties>;
  arrows: { startSquare: string; endSquare: string; color: string }[];
  badge: { square: string; classification: Classification } | null;
  players: PlayerInfo;
  analyzed: boolean;
  analyzing: boolean;
  progress: number;
  error: string | null;
  extractedCount: number | null;
  extractedGameId: string | null;
  onLoadPgn: (pgn: string) => void;
  onPickGame: (game: ChessComGame, username: string) => void;
  onAnalyze: () => void;
  onCancel: () => void;
  onReset: () => void;
  selectedNode: StateTreeNode | null;
  chain: StateTreeNode[];
  selectedIndex: number;
  stats: AnalysisStats | null;
  onSelectIndex: (i: number) => void;
  onSelectNodeId: (id: string) => void;
  orientation: "white" | "black";
  onFlipBoard: () => void;
  soundOn: boolean;
  onToggleSound: () => void;
}) {
  const { ct } = useChessI18n();
  const stageRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const botRef = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState(0);
  const [chrome, setChrome] = useState({ topH: 0, botH: 0 });
  const [isMobile, setIsMobile] = useState(false);
  const [mobileTab, setMobileTab] = useState<"moves" | "analysis">("moves");

  // ── Game-review "Explain" / "Best" / "Next" actions (chess.com-style,
  // 100% engine-driven — no network call, no AI token cost for either). ────
  const [preview, setPreview] = useState<BestLinePreview | null>(null);
  const [explain, setExplain] = useState<ExplainState | null>(null);

  // Leaving the move that triggered a preview/explanation clears it — stale
  // board state from a different ply would otherwise linger.
  useEffect(() => {
    setPreview(null);
    setExplain(null);
  }, [selectedNode?.id]);

  const showBestLine = useCallback(
    (nodeId: string, startFen: string, moves: EngineMove[]) => {
      setExplain(null); // Best and Explain both drive the board — mutually exclusive.
      setPreview(buildBestLinePreview(nodeId, startFen, moves));
    },
    [],
  );

  const stepPreview = useCallback((delta: number) => {
    setPreview((p) => {
      if (!p) return p;
      const next = Math.max(0, Math.min(p.fens.length - 1, p.step + delta));
      return next === p.step ? p : { ...p, step: next };
    });
  }, []);

  const closePreview = useCallback(() => setPreview(null), []);

  const startExplain = useCallback(
    (nodeId: string, baselineFen: string, lines: ExplainLineData[]) => {
      setPreview(null);
      setExplain({ nodeId, baselineFen, lines, activeLine: 0, step: 0, playing: false });
    },
    [],
  );

  const setExplainLine = useCallback((lineIndex: number) => {
    setExplain((e) => (e ? { ...e, activeLine: lineIndex, step: 0, playing: false } : e));
  }, []);

  const stepExplain = useCallback((delta: number) => {
    setExplain((e) => {
      if (!e) return e;
      const line = e.lines[e.activeLine];
      const next = Math.max(0, Math.min(line.fens.length - 1, e.step + delta));
      return next === e.step ? { ...e, playing: false } : { ...e, step: next, playing: false };
    });
  }, []);

  const toggleExplainAutoPlay = useCallback(() => {
    setExplain((e) => {
      if (!e) return e;
      const line = e.lines[e.activeLine];
      // Starting from the end restarts from the top.
      const atEnd = e.step >= line.fens.length - 1;
      return { ...e, playing: !e.playing, step: !e.playing && atEnd ? 0 : e.step };
    });
  }, []);

  const closeExplain = useCallback(() => setExplain(null), []);

  // Auto-play: chained timeout so it self-stops at the end of the line and
  // never drifts out of sync with manual stepping.
  useEffect(() => {
    if (!explain?.playing) return;
    const line = explain.lines[explain.activeLine];
    if (explain.step >= line.fens.length - 1) {
      setExplain((e) => (e ? { ...e, playing: false } : e));
      return;
    }
    const id = window.setTimeout(() => {
      setExplain((e) => {
        if (!e || !e.playing) return e;
        const ln = e.lines[e.activeLine];
        return { ...e, step: Math.min(ln.fens.length - 1, e.step + 1) };
      });
    }, 900);
    return () => window.clearTimeout(id);
  }, [explain]);

  const activePreview =
    preview && selectedNode && preview.nodeId === selectedNode.id
      ? preview
      : null;
  const activeExplain =
    explain && selectedNode && explain.nodeId === selectedNode.id
      ? explain
      : null;
  const activeExplainLine = activeExplain
    ? activeExplain.lines[activeExplain.activeLine]
    : null;

  // Best and Explain both temporarily override the board with a hypothetical
  // line; they're mutually exclusive, so unify them into one playback for the
  // board-display computation below.
  const activePlayback: LinePlayback & { step: number } | null = activeExplainLine
    ? { ...activeExplainLine, step: activeExplain!.step }
    : activePreview;

  const displayFen = activePlayback ? activePlayback.fens[activePlayback.step] : fen;
  const playbackUci = activePlayback?.ucis[activePlayback.step];
  // Hypothetical-line arrow is green (distinct from the amber "engine
  // suggestion for the current position" arrow) so the two never look alike.
  const displayArrows = activePlayback
    ? playbackUci
      ? [{
          startSquare: playbackUci.slice(0, 2),
          endSquare: playbackUci.slice(2, 4),
          color: "rgba(16, 185, 129, 0.9)",
        }]
      : []
    : arrows;
  const displayBadge = activePlayback ? null : badge;
  const displaySquareStyles = activePlayback
    ? (() => {
        if (!playbackUci) return {};
        const from = playbackUci.slice(0, 2);
        const to = playbackUci.slice(2, 4);
        const color = "rgba(16, 185, 129, 0.45)";
        return { [from]: { background: color }, [to]: { background: color } };
      })()
    : squareStyles;

  // Check / checkmate indicator — a soft red ring on the checked king's
  // square, independent of (and layered on top of) whatever else is
  // highlighted (last move, best-line preview, etc.).
  const checkedKingSquare = useMemo(() => {
    try {
      const board = new Chess(displayFen);
      if (!board.inCheck()) return null;
      const turn = board.turn();
      for (const row of board.board()) {
        for (const sq of row) {
          if (sq && sq.type === "k" && sq.color === turn) return sq.square;
        }
      }
    } catch {
      // malformed/transitional FEN — no indicator rather than a crash
    }
    return null;
  }, [displayFen]);

  const boardSquareStyles = checkedKingSquare
    ? {
        ...displaySquareStyles,
        [checkedKingSquare]: {
          ...(displaySquareStyles[checkedKingSquare] ?? {}),
          boxShadow: "inset 0 0 0 9999px rgba(239, 68, 68, 0.38)",
        },
      }
    : displaySquareStyles;

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const sync = () => {
      const W = el.clientWidth;
      const H = el.clientHeight;
      if (W <= 0 || H <= 0) return;
      const topH = topRef.current?.offsetHeight ?? 0;
      const botH = botRef.current?.offsetHeight ?? 0;
      const mobile = W < 700;
      setIsMobile(mobile);
      if (mobile) {
        const vv = window.visualViewport;
        const vw =
          vv && vv.width > 0 ? vv.width : W;
        // Prefer real viewport width so the square isn't artificially narrower than the glass (chess.com-style full bleed).
        const availW =
          Math.floor(Math.min(W, vw)) - EVAL_BAR_RESERVE_MOBILE;
        const chromeMeasured = topH + botH;
        const chromeV = Math.max(chromeMeasured, 44);
        const vh = vv && vv.height > 0 ? vv.height : H;
        const maxByHeight = Math.max(
          0,
          Math.min(H - chromeV - MOBILE_BOARD_EDGE_PAD, vh - chromeV - MOBILE_BOARD_EDGE_PAD),
        );
        // Do not use SHELL_BOARD_MAX here — on tablets just under 700px width the 520 cap left large
        // side gutters; phone portrait is still limited by availW via the min().
        const next = Math.max(
          SHELL_BOARD_MIN,
          Math.min(availW, maxByHeight),
        );
        setEdge(Math.floor(next));
        setChrome({ topH, botH });
      } else {
        const verticalChrome = topH + botH + SHELL_BOARD_PAD * 2;
        const horizontalChrome =
          SHELL_LEFT_W + SHELL_RIGHT_W + SHELL_BOARD_PAD * 2 + EVAL_BAR_RESERVE;
        const availW = W - horizontalChrome;
        const availH = H - verticalChrome;
        const next = Math.max(
          SHELL_BOARD_MIN,
          Math.floor(
            Math.min(Math.max(0, availW), Math.max(0, availH), SHELL_BOARD_MAX),
          ),
        );
        setEdge(next);
        setChrome({ topH, botH });
      }
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    if (topRef.current) ro.observe(topRef.current);
    if (botRef.current) ro.observe(botRef.current);
    window.visualViewport?.addEventListener("resize", sync);
    return () => {
      ro.disconnect();
      window.visualViewport?.removeEventListener("resize", sync);
    };
  }, []);

  const evalReserve = isMobile ? EVAL_BAR_RESERVE_MOBILE : EVAL_BAR_RESERVE;
  const swipeBoardRow = useSwipeStep({
    enabled: isMobile && hasGame && chain.length > 1,
    chainLen: chain.length,
    selectedIndex,
    onSelectIndex,
  });

  // ── Shared board section (used by both mobile and desktop) ───────────────
  const boardSection = (
    <>
      <div ref={topRef} style={{ paddingLeft: evalReserve }}>
        <PlayerLabel
          name={orientation === "white" ? players.blackName : players.whiteName}
          elo={orientation === "white" ? players.blackElo : players.whiteElo}
          colour={orientation === "white" ? "black" : "white"}
          compact={isMobile}
        />
      </div>

      {edge > 0 ? (
        <div
          className={
            (isMobile && hasGame && chain.length > 1
              ? "flex touch-pan-y"
              : "flex") + (isMobile ? " mx-auto" : "")
          }
          style={{ height: edge, width: edge + evalReserve }}
          {...(isMobile && hasGame && chain.length > 1 ? swipeBoardRow : {})}
        >
          <EvaluationBar
            evaluation={evaluation}
            height={edge}
            flipped={orientation === "black"}
            size={isMobile ? "slim" : "default"}
          />
          <div
            className="relative shrink-0"
            style={{ width: edge, height: edge }}
          >
            <ChessBoardWrapper
              className={
                isMobile
                  ? "overflow-hidden rounded-none sm:rounded-xl"
                  : "overflow-hidden rounded-xl"
              }
              fixedEdgeNotation={!isMobile}
              forcedBoardWidth={edge}
              useViewportSizeFallback={false}
              options={{
                position: displayFen,
                allowDragging: false,
                squareStyles: boardSquareStyles,
                arrows: displayArrows,
                boardOrientation: orientation,
                showAnimations: false,
              }}
            />
            {displayBadge ? (
              <BoardClassificationBadge
                size={edge}
                square={displayBadge.square}
                classification={displayBadge.classification}
                flipped={orientation === "black"}
              />
            ) : null}
          </div>
        </div>
      ) : null}

      <div
        ref={botRef}
        className={`flex items-center justify-between ${isMobile ? "py-0.5" : ""}`}
        style={{ paddingLeft: evalReserve }}
      >
        <PlayerLabel
          name={orientation === "white" ? players.whiteName : players.blackName}
          elo={orientation === "white" ? players.whiteElo : players.blackElo}
          colour={orientation === "white" ? "white" : "black"}
          compact={isMobile}
        />
        <span className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={onToggleSound}
            title={soundOn ? "Tắt âm thanh nước đi" : "Bật âm thanh nước đi"}
            aria-label={soundOn ? "Tắt âm thanh nước đi" : "Bật âm thanh nước đi"}
            aria-pressed={soundOn}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            {soundOn ? <Volume2 className="h-4 w-4" aria-hidden /> : <VolumeX className="h-4 w-4" aria-hidden />}
          </button>
          <button
            type="button"
            onClick={onFlipBoard}
            title="Flip board"
            aria-label="Flip board"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            <FlipVertical2 className="h-4 w-4" aria-hidden />
          </button>
        </span>
      </div>
    </>
  );

  // ── MOBILE layout ────────────────────────────────────────────────────────
  if (isMobile) {
    const scrollBottomPad =
      hasGame
        ? "pb-[max(6.75rem,calc(5.25rem+env(safe-area-inset-bottom,0px)))]"
        : undefined;
    const stageOverflow =
      hasGame
        ? "overflow-hidden"
        : "overflow-y-auto overscroll-y-contain [-webkit-overflow-scrolling:touch] touch-pan-y";
    return (
      <>
        <div
          ref={stageRef}
          className={`flex h-full min-h-0 w-full flex-1 flex-col overflow-x-hidden bg-white dark:bg-[#262421] ${stageOverflow} ${scrollBottomPad ?? ""}`}
        >
        {!hasGame ? (
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-4">
            <div className="flex flex-col gap-3 py-2">
              <SidebarTitle eyebrow="Analysis" title={ct("chessAnalysisTitle")} />
              <ChessComLoader
                initialUsername={DEFAULT_CHESS_COM_USERNAME}
                onPick={onPickGame}
              />
              {error ? (
                <p className="rounded-md bg-red-50 p-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-200">
                  {error}
                </p>
              ) : null}
            </div>
          </div>
        ) : (
          <>
            <div className="w-full shrink-0 border-b border-zinc-100 dark:border-zinc-800">
              {boardSection}
            </div>

            {/* Analyze progress bar */}
            {analyzing ? (
              <div className="shrink-0 border-b border-zinc-100 px-4 py-2 dark:border-zinc-800">
                <div className="h-1.5 overflow-hidden rounded bg-zinc-100 dark:bg-zinc-800">
                  <div
                    className="h-full bg-emerald-500 transition-[width]"
                    style={{ width: `${Math.round(progress * 100)}%` }}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 text-zinc-500">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    {ct("chessReviewAnalyzing")} {Math.round(progress * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={onCancel}
                    className="font-medium text-zinc-500 underline-offset-4 hover:text-zinc-800 hover:underline"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : null}

            {/* Tab bar */}
            <div className="flex shrink-0 border-b border-zinc-200 dark:border-zinc-700">
              <button
                type="button"
                onClick={() => setMobileTab("moves")}
                className={`flex-1 py-1.5 text-xs font-semibold transition ${
                  mobileTab === "moves"
                    ? "border-b-2 border-emerald-500 text-emerald-700 dark:text-emerald-400"
                    : "text-zinc-500 dark:text-zinc-400"
                }`}
              >
                Moves
              </button>
              <button
                type="button"
                onClick={() => setMobileTab("analysis")}
                className={`flex-1 py-1.5 text-xs font-semibold transition ${
                  mobileTab === "analysis"
                    ? "border-b-2 border-emerald-500 text-emerald-700 dark:text-emerald-400"
                    : "text-zinc-500 dark:text-zinc-400"
                }`}
              >
                Analysis
              </button>
            </div>

            <div
              className={
                hasGame && chain.length > 1
                  ? "flex min-h-0 flex-1 flex-col overflow-hidden"
                  : "shrink-0"
              }
              style={
                hasGame && chain.length > 1 && (analyzed || mobileTab === "analysis")
                  ? { minHeight: MOBILE_ANALYSIS_TAB_PANEL_MIN_HEIGHT }
                  : undefined
              }
            >
              {mobileTab === "moves" ? (
                <>
                  {hasGame && chain.length > 1 ? (
                    analyzed ? (
                      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden px-3 pb-2 pt-1">
                        <div className="shrink-0">
                          {selectedNode?.state.move ? (
                            <MoveTitleCard
                              selectedNode={selectedNode}
                              moveNumber={Math.max(
                                1,
                                Math.ceil(selectedIndex / 2),
                              )}
                              selectedIndex={selectedIndex}
                              chainLength={chain.length}
                              onSelectIndex={onSelectIndex}
                              preview={activePreview}
                              onShowBestLine={showBestLine}
                              onStepPreview={stepPreview}
                              onClosePreview={closePreview}
                              explain={activeExplain}
                              onStartExplain={startExplain}
                              onSetExplainLine={setExplainLine}
                              onStepExplain={stepExplain}
                              onToggleExplainAutoPlay={toggleExplainAutoPlay}
                              onCloseExplain={closeExplain}
                            />
                          ) : (
                            <div className="rounded-lg border border-dashed border-zinc-200 bg-zinc-50/90 px-4 py-5 text-center dark:border-zinc-700 dark:bg-zinc-900/40">
                              <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                                Starting position
                              </p>
                              <p className="mt-2 max-w-[16rem] mx-auto text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                                Use ◀ ▶ below to step through moves — analysis
                                shows for each played move.
                              </p>
                            </div>
                          )}
                        </div>
                        <MoveList
                          chain={chain}
                          selectedIndex={selectedIndex}
                          selectedNodeId={
                            chain[selectedIndex]?.id ?? chain[0]?.id ?? ""
                          }
                          onSelect={onSelectNodeId}
                          compact
                          listClassName={`${MOVE_LIST_SCROLL_MAX_H} rounded-lg border border-zinc-100 bg-white dark:border-zinc-800 dark:bg-zinc-900/40`}
                        />
                      </div>
                    ) : (
                      <div className="flex min-h-0 flex-1 flex-col px-2 pb-2 pt-0">
                        <MoveList
                          chain={chain}
                          selectedIndex={selectedIndex}
                          selectedNodeId={
                            chain[selectedIndex]?.id ?? chain[0]?.id ?? ""
                          }
                          onSelect={onSelectNodeId}
                          compact
                          listClassName={`${MOVE_LIST_SCROLL_MAX_H} rounded-lg border border-zinc-100 bg-white dark:border-zinc-800 dark:bg-zinc-900/40`}
                        />
                      </div>
                    )
                  ) : null}
                </>
              ) : (
                <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 pb-2 pt-1 [-ms-overflow-style:none] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-zinc-300/80 dark:[&::-webkit-scrollbar-thumb]:bg-zinc-600">
                  {analyzed ? (
                    <>
                      <EvalGraph
                        chain={chain}
                        selectedIndex={selectedIndex}
                        onSelect={onSelectIndex}
                      />
                      <AccuracyTiles
                        whiteAccuracy={stats?.white}
                        blackAccuracy={stats?.black}
                        whiteName={players.whiteName}
                        blackName={players.blackName}
                      />
                      <ClassificationStatsPanel
                        chain={chain}
                        analyzed
                        whiteName={players.whiteName}
                        blackName={players.blackName}
                      />
                      {extractedCount !== null && extractedCount > 0 && extractedGameId && (
                        <Link
                          href={`/chess/games?gameId=${encodeURIComponent(extractedGameId)}`}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-orange-300 bg-orange-50 px-3 py-2.5 text-[13px] font-bold text-orange-800 shadow-sm transition hover:bg-orange-100 dark:border-orange-800/50 dark:bg-orange-950/30 dark:text-orange-200 dark:hover:bg-orange-900/40"
                        >
                          <Swords className="h-4 w-4 shrink-0" aria-hidden />
                          Train these positions
                        </Link>
                      )}
                    </>
                  ) : (
                    <div className="flex shrink-0 flex-col gap-2">
                      <ClassificationStatsPanel
                        chain={chain}
                        analyzed={false}
                        analyzing={analyzing}
                        whiteName={players.whiteName}
                        blackName={players.blackName}
                      />
                      {!analyzing ? (
                        <>
                          <button
                            type="button"
                            onClick={onAnalyze}
                            style={{ backgroundColor: "#769656" }}
                            className="flex w-full shrink-0 items-center justify-center gap-1.5 rounded-lg py-2.5 text-[13px] font-bold text-white shadow-sm transition hover:brightness-95"
                          >
                            <Play className="h-4 w-4" fill="currentColor" />
                            {ct("chessAnalysisRun")}
                          </button>
                          {error ? (
                            <p className="rounded-md bg-red-50 p-2 text-[11px] text-red-700 dark:bg-red-950/40 dark:text-red-200">
                              {error}
                            </p>
                          ) : null}
                        </>
                      ) : null}
                    </div>
                  )}
                </div>
              )}
            </div>

          </>
        )}
        </div>
        {hasGame ? (
          <MobileMoveNav
            chainLen={chain.length}
            selectedIndex={selectedIndex}
            onSelectIndex={onSelectIndex}
            onReset={onReset}
            analyzing={analyzing}
          />
        ) : null}
      </>
    );
  }

  // ── DESKTOP layout ───────────────────────────────────────────────────────
  const cardWidth =
    edge > 0
      ? SHELL_LEFT_W +
        EVAL_BAR_RESERVE +
        edge +
        SHELL_BOARD_PAD * 2 +
        SHELL_RIGHT_W
      : undefined;
  const cardHeight =
    edge > 0
      ? edge + SHELL_BOARD_PAD * 2 + chrome.topH + chrome.botH
      : undefined;

  return (
    <div
      ref={stageRef}
      className="flex h-full min-h-0 w-full min-w-0 flex-1 items-center justify-center overflow-hidden bg-zinc-100 dark:bg-[#1e1e1e]"
    >
      <div
        className="flex max-h-full shrink-0 flex-row overflow-hidden rounded-lg shadow-xl ring-1 ring-black/10 dark:shadow-2xl dark:ring-white/5"
        style={{
          width: cardWidth,
          height: cardHeight,
          maxWidth: `min(100%, ${SHELL_COMBO_MAX}px)`,
        }}
      >
        {/* ── LEFT: Back / title / picker (no game) or analyze tools ── */}
        <aside
          className="flex min-h-0 shrink-0 flex-col bg-white dark:bg-[#262421]"
          style={{ width: SHELL_LEFT_W }}
        >
          <Link
            href="/chess"
            className="flex shrink-0 items-center gap-1 px-4 pb-1 pt-3 text-xs font-semibold text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            {ct("chessBack")}
          </Link>

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="shrink-0 px-4">
              <div className="flex flex-col gap-3 py-2">
                <SidebarTitle eyebrow="Analysis" title={ct("chessAnalysisTitle")} />

                {!hasGame ? (
                  <>
                    <ChessComLoader
                      initialUsername={DEFAULT_CHESS_COM_USERNAME}
                      onPick={onPickGame}
                    />
                    {error ? (
                      <p className="rounded-md bg-red-50 p-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-200">
                        {error}
                      </p>
                    ) : null}
                  </>
                ) : (
                  <>
                    {!analyzing ? (
                      <button
                        type="button"
                        onClick={onReset}
                        className="inline-flex w-fit items-center gap-1 text-[11px] font-medium text-zinc-500 underline-offset-4 transition hover:text-zinc-800 hover:underline dark:text-zinc-400 dark:hover:text-zinc-200"
                      >
                        <RotateCcw className="h-3 w-3" /> Choose another game
                      </button>
                    ) : null}

                    {extractedCount !== null && (
                      <div className="flex flex-col gap-1.5">
                        <p className={`rounded-md px-2 py-1.5 text-[11px] font-medium ${extractedCount > 0 ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200" : "bg-zinc-50 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"}`}>
                          {extractedCount > 0
                            ? `${extractedCount} mistake${extractedCount === 1 ? "" : "s"} added to From my games`
                            : "No mistakes found — clean game!"}
                        </p>
                        {extractedCount > 0 && extractedGameId && (
                          <Link
                            href={`/chess/games?gameId=${encodeURIComponent(extractedGameId)}`}
                            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-orange-300 bg-orange-50 px-2.5 py-1.5 text-[11px] font-semibold text-orange-800 transition hover:bg-orange-100 dark:border-orange-800/50 dark:bg-orange-950/30 dark:text-orange-200 dark:hover:bg-orange-900/40"
                          >
                            <Swords className="h-3 w-3 shrink-0" aria-hidden />
                            Train these positions
                          </Link>
                        )}
                      </div>
                    )}
                    {!analyzed ? (
                      <div className="flex flex-col gap-2">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                          Ready to analyze
                        </p>
                        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11px]">
                          <dt className="text-zinc-500 dark:text-zinc-400">
                            Engine
                          </dt>
                          <dd className="font-mono text-zinc-700 dark:text-zinc-200">
                            Stockfish 17 (lite)
                          </dd>
                          <dt className="text-zinc-500 dark:text-zinc-400">
                            Depth
                          </dt>
                          <dd className="font-mono text-zinc-700 dark:text-zinc-200">
                            {DEFAULT_DEPTH}
                          </dd>
                          <dt className="text-zinc-500 dark:text-zinc-400">
                            MultiPV
                          </dt>
                          <dd className="font-mono text-zinc-700 dark:text-zinc-200">
                            2
                          </dd>
                        </dl>
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            </div>

            {hasGame ? (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden border-t border-zinc-100 dark:border-zinc-800">
                <p className="shrink-0 px-4 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  {Math.max(
                    1,
                    Math.ceil(Math.max(0, chain.length - 1) / 2),
                  ).toLocaleString()}{" "}
                  moves
                </p>
                <div className="min-h-0 flex-1 overflow-hidden px-4 pb-3">
                  <MoveList
                    chain={chain}
                    selectedNodeId={selectedNode?.id ?? ""}
                    onSelect={onSelectNodeId}
                    listClassName={MOVE_LIST_SCROLL_MAX_H}
                  />
                </div>
              </div>
            ) : null}

            {hasGame && !analyzed ? (
              <div className="shrink-0 border-t border-zinc-200/80 px-4 pb-3 pt-3 dark:border-zinc-700/50">
                {analyzing ? (
                  <div className="flex flex-col gap-2">
                    <div className="h-2 overflow-hidden rounded bg-zinc-100 dark:bg-zinc-800">
                      <div
                        className="h-full bg-emerald-500 transition-[width]"
                        style={{ width: `${Math.round(progress * 100)}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 text-zinc-500">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        {ct("chessReviewAnalyzing")} {Math.round(progress * 100)}%
                      </span>
                      <button
                        type="button"
                        onClick={onCancel}
                        className="font-medium text-zinc-500 underline-offset-4 hover:text-zinc-800 hover:underline"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={onAnalyze}
                    style={{ backgroundColor: "#769656" }}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg py-2.5 text-[13px] font-bold text-white shadow-sm transition hover:brightness-95"
                  >
                    <Play className="h-4 w-4" fill="currentColor" />
                    {ct("chessAnalysisRun")}
                  </button>
                )}
                {error ? (
                  <p className="mt-2 rounded-md bg-red-50 p-2 text-[11px] text-red-700 dark:bg-red-950/40 dark:text-red-200">
                    {error}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        </aside>

        {/* ── CENTER: top chip → eval+board → bottom chip ── */}
        <div
          className="flex min-h-0 min-w-0 flex-col items-stretch bg-white dark:bg-[#262421]"
          style={{ padding: SHELL_BOARD_PAD }}
        >
          {boardSection}
        </div>

        {/* ── RIGHT: move analysis card + eval graph + accuracies + classification counts
             (chess.com puts the whole review panel on this side — card on top). ── */}
        <aside
          className="flex min-h-0 shrink-0 flex-col bg-white dark:bg-[#262421]"
          style={{ width: SHELL_RIGHT_W }}
        >
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
            <div className="flex flex-col gap-3">
              {analyzed ? (
                <>
                  {selectedNode?.state.move ? (
                    <MoveTitleCard
                      selectedNode={selectedNode}
                      moveNumber={Math.max(1, Math.ceil(selectedIndex / 2))}
                      selectedIndex={selectedIndex}
                      chainLength={chain.length}
                      onSelectIndex={onSelectIndex}
                      preview={activePreview}
                      onShowBestLine={showBestLine}
                      onStepPreview={stepPreview}
                      onClosePreview={closePreview}
                      explain={activeExplain}
                      onStartExplain={startExplain}
                      onSetExplainLine={setExplainLine}
                      onStepExplain={stepExplain}
                      onToggleExplainAutoPlay={toggleExplainAutoPlay}
                      onCloseExplain={closeExplain}
                    />
                  ) : null}
                  {/* Overview stats only show at the starting position — the
                      moment a move is selected this collapses in favor of the
                      move card, same as chess.com replacing its summary panel
                      once you step into the move-by-move review. */}
                  {!selectedNode?.state.move ? (
                    <>
                      <EvalGraph
                        chain={chain}
                        selectedIndex={selectedIndex}
                        onSelect={onSelectIndex}
                      />
                      <AccuracyTiles
                        whiteAccuracy={stats?.white}
                        blackAccuracy={stats?.black}
                        whiteName={players.whiteName}
                        blackName={players.blackName}
                      />
                      <ClassificationStatsPanel
                        chain={chain}
                        analyzed
                        whiteName={players.whiteName}
                        blackName={players.blackName}
                      />
                    </>
                  ) : null}
                </>
              ) : (
                <ClassificationStatsPanel
                  chain={chain}
                  analyzed={false}
                  analyzing={analyzing}
                  whiteName={players.whiteName}
                  blackName={players.blackName}
                />
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

/** Classification badge overlaid on the destination square of the played move,
 *  straddling its top-right corner (chess.com style), clamped inside the board. */
function BoardClassificationBadge({
  size,
  square,
  classification,
  flipped = false,
}: {
  size: number;
  square: string;
  classification: Classification;
  flipped?: boolean;
}) {
  const style = CLASSIFICATION_STYLES[classification];
  const Icon = style.icon;

  // Square geometry. Default (white-orientation): file a→h is left→right,
  // rank 1→8 is bottom→top. When flipped (black-orientation) the board is
  // rotated 180°, so file a is on the right and rank 1 is at the top.
  const file = square.charCodeAt(0) - 97; // a=0
  const rank = parseInt(square[1] ?? "0", 10);
  if (Number.isNaN(rank) || file < 0 || file > 7 || rank < 1 || rank > 8) {
    return null;
  }
  const squareSize = size / 8;
  const badgeSize = Math.max(18, Math.round(squareSize * 0.44));

  // Centre the badge on the top-right corner of the destination square
  // (visual, after orientation), then clamp so it never leaves the board.
  const visualFile = flipped ? 7 - file : file;
  const visualRowFromTop = flipped ? rank - 1 : 8 - rank;
  const cornerX = (visualFile + 1) * squareSize;
  const cornerY = visualRowFromTop * squareSize;
  const left = Math.min(size - badgeSize, cornerX - badgeSize * 0.6);
  const top = Math.max(0, cornerY - badgeSize * 0.4);

  return (
    <div
      className="pointer-events-none absolute z-20 flex items-center justify-center rounded-full shadow-[0_2px_4px_rgba(0,0,0,0.35)] ring-2 ring-white"
      style={{
        left,
        top,
        width: badgeSize,
        height: badgeSize,
        background: style.solid,
      }}
      title={style.label}
      aria-label={style.label}
    >
      <Icon
        className="text-white drop-shadow"
        style={{ width: badgeSize * 0.62, height: badgeSize * 0.62 }}
        strokeWidth={3}
        aria-hidden
      />
    </div>
  );
}

/** Per-player classification counts (replaces the long move list). */
// Theory is intentionally NOT in this list — both players follow the same
// opening line, so its per-side count is identical and meaningless as a
// comparison metric. Surfaced as a single-value metadata line above the
// table instead ("Followed theory through move N").
const STATS_CLASSIFICATIONS: Classification[] = [
  Classification.BRILLIANT,
  Classification.CRITICAL,
  Classification.BEST,
  Classification.EXCELLENT,
  Classification.OKAY,
  Classification.INACCURACY,
  Classification.MISTAKE,
  Classification.BLUNDER,
];

function ClassificationStatsPanel({
  chain,
  analyzed,
  analyzing = false,
  whiteName,
  blackName,
}: {
  chain: StateTreeNode[];
  analyzed: boolean;
  analyzing?: boolean;
  whiteName: string;
  blackName: string;
}) {
  const { ct } = useChessI18n();
  const counts = useMemo(() => {
    // Walk every classification we know about — even Theory, which we
    // surface separately. Keeps the loop a single pass.
    const ALL_CLS = [...STATS_CLASSIFICATIONS, Classification.THEORY];
    const c: Record<string, { white: number; black: number }> = {};
    for (const cls of ALL_CLS) c[cls] = { white: 0, black: 0 };
    for (const node of chain) {
      const cls = node.state.classification;
      if (!cls || !c[cls]) continue;
      if (node.state.moveColour === PieceColour.WHITE) c[cls].white++;
      else if (node.state.moveColour === PieceColour.BLACK) c[cls].black++;
    }
    return c;
  }, [chain]);

  if (!analyzed) {
    return (
      <div className="flex flex-col items-center gap-2 px-2 py-6 text-center">
        {analyzing ? (
          <Loader2
            className="h-8 w-8 animate-spin text-zinc-300 dark:text-zinc-600"
            aria-hidden
          />
        ) : (
          <BarChart3
            className="h-8 w-8 text-zinc-300 dark:text-zinc-600"
            aria-hidden
          />
        )}
        <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
          {analyzing
            ? "Analysing — counts and accuracies will appear here when Stockfish finishes."
            : "Run analysis to see per-player classification counts and accuracies."}
        </p>
      </div>
    );
  }

  // Theory ply count = white theory moves + black theory moves (both halves
  // of each "in-book" position). Surfaced as a single-line metadata above
  // the comparison table — value is identical for both players, so the
  // table row was meaningless.
  const theoryPlies =
    counts[Classification.THEORY].white + counts[Classification.THEORY].black;
  const theoryFullmove = Math.ceil(theoryPlies / 2);

  // Grid template:
  //   [label = minmax(8rem, 1fr)] [white# 2rem] [icon 1.25rem] [black# 2rem]
  // The minmax floor stops the label column from collapsing when the right
  // pane is at its narrowest — previous version used a bare `1fr` which
  // could shrink to 0 and clip the leading characters of "Brilliant" /
  // "Inaccuracy" / etc. 8rem (128px) comfortably fits "Inaccuracy" (the
  // longest label) plus a few px of breathing room.
  const ROW_COLS = "grid-cols-[minmax(8rem,1fr)_2rem_1.25rem_2rem]";
  return (
    <div className="overflow-hidden rounded-lg border border-zinc-200 text-zinc-700 dark:border-zinc-700 dark:text-zinc-100">
      {theoryPlies > 0 ? (
        <p
          className="border-b border-zinc-100 bg-amber-50/50 px-3 py-1.5 text-[11px] text-zinc-600 dark:border-zinc-800 dark:bg-amber-950/20 dark:text-zinc-300"
          title={`Both players followed opening theory through move ${theoryFullmove}`}
        >
          <span className="font-semibold text-amber-700 dark:text-amber-300">
            {ct("chessAnalysisTheory")}
          </span>{" "}
          followed through move {theoryFullmove}
        </p>
      ) : null}
      {/* Header — chess-piece dot icons instead of usernames. Usernames
           truncated to "Pacan…" / "kentr…" looked like a render bug; the
           ○/● dots map directly to the piece colour each player controls. */}
      <div
        className={`grid ${ROW_COLS} items-center gap-2 border-b border-zinc-100 bg-zinc-50 px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:border-zinc-800 dark:bg-zinc-800/40 dark:text-zinc-400`}
      >
        <span aria-hidden />
        <span
          aria-label={`White (${whiteName})`}
          title={whiteName}
          className="flex justify-end"
        >
          <span
            className="inline-block h-3 w-3 rounded-full ring-1 ring-zinc-300 dark:ring-zinc-600"
            style={{ background: "#f8fafc" }}
          />
        </span>
        <span aria-hidden />
        <span
          aria-label={`Black (${blackName})`}
          title={blackName}
          className="flex justify-end"
        >
          <span
            className="inline-block h-3 w-3 rounded-full ring-1 ring-zinc-300 dark:ring-zinc-600"
            style={{ background: "#0a0a0a" }}
          />
        </span>
      </div>
      <ul className="divide-y divide-zinc-100 dark:divide-zinc-800/60">
        {STATS_CLASSIFICATIONS.map((cls) => {
          const style = CLASSIFICATION_STYLES[cls];
          const row = counts[cls];
          return (
            <li
              key={cls}
              className={`grid ${ROW_COLS} items-center gap-2 px-3 py-1.5 text-sm`}
            >
              <span
                className={`whitespace-nowrap text-[13px] font-medium ${style.rowText}`}
              >
                {style.label}
              </span>
              <span className="text-right font-mono tabular-nums text-zinc-600 dark:text-zinc-300">
                {row.white}
              </span>
              <span className="flex items-center justify-center">
                <ClassificationBadge classification={cls} size={18} />
              </span>
              <span className="text-right font-mono tabular-nums text-zinc-600 dark:text-zinc-300">
                {row.black}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
