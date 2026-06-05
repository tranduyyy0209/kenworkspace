/**
 * Auto-sync trainable positions from the user's latest Chess.com game.
 * Runs Stockfish in-browser, then POSTs to /api/chess/game-puzzles/extract.
 */

import { authFetch } from "@/lib/auth-context";
import { createGameEvaluator } from "@/lib/chess/analysis/evaluate";
import { parsePgnToStateTree } from "@/lib/chess/analysis/pgn-to-tree";
import { stripParents } from "@/lib/chess/analysis/persistence";
import { fetchLatestChessComGame, type ChessComGame } from "@/lib/chess/analysis/chess-com";
import { getGameAnalysis } from "@/lib/chess/analysis/wintrchess/report";
import { loadOpenings } from "@/lib/chess/analysis/wintrchess/utils/opening";
import { STARTING_FEN } from "@/lib/chess/analysis/wintrchess/constants/pieces";
import { gameIdFromPgn } from "@/lib/chess/game-puzzle-id";
import { CHESS_PUZZLE_PROGRESS_EVENT } from "@/lib/chess/game-puzzle-nav";

export const DEFAULT_CHESS_COM_USERNAME = "kentran0209";

const SYNCED_URLS_KEY = "ken_chess_synced_game_urls_v1";
const SYNCED_GAME_IDS_KEY = "ken_chess_synced_game_ids_v1";
const ANALYSIS_DEPTH = 14;

export type AutoSyncResult =
  | {
      status: "skipped";
      reason:
        | "already_synced"
        | "no_game"
        | "no_pgn"
        | "in_progress"
        | "pending_puzzles";
      pending?: number;
    }
  | {
      status: "done";
      gameUrl: string;
      extracted: number;
      inserted: number;
      existed: number;
    }
  | { status: "error"; message: string };

function readSyncedUrls(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(SYNCED_URLS_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as unknown;
    return new Set(Array.isArray(arr) ? arr.filter((u) => typeof u === "string") : []);
  } catch {
    return new Set();
  }
}

function readSyncedGameIds(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(SYNCED_GAME_IDS_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as unknown;
    return new Set(Array.isArray(arr) ? arr.filter((id) => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

async function storeSyncedGameId(pgn: string): Promise<void> {
  if (!pgn.trim() || typeof window === "undefined") return;
  try {
    const id = await gameIdFromPgn(pgn);
    const ids = readSyncedGameIds();
    ids.add(id);
    window.localStorage.setItem(SYNCED_GAME_IDS_KEY, JSON.stringify([...ids].slice(-200)));
  } catch {
    /* ignore */
  }
}

export function markChessGameSynced(gameUrl: string, pgn?: string): void {
  if (typeof window === "undefined") return;
  try {
    if (gameUrl) {
      const urls = readSyncedUrls();
      urls.add(gameUrl);
      window.localStorage.setItem(SYNCED_URLS_KEY, JSON.stringify([...urls].slice(-200)));
    }
    if (pgn?.trim()) void storeSyncedGameId(pgn);
  } catch {
    /* ignore quota */
  }
}

export async function isChessGameSynced(
  gameUrl: string,
  pgn?: string,
): Promise<boolean> {
  if (gameUrl && readSyncedUrls().has(gameUrl)) return true;
  if (pgn?.trim()) {
    const id = await gameIdFromPgn(pgn);
    if (readSyncedGameIds().has(id)) return true;
  }
  return false;
}

let activeSync: Promise<AutoSyncResult> | null = null;

async function fetchGateStatus(): Promise<{ blocked: boolean; pending: number }> {
  try {
    const res = await authFetch("/api/chess/game-puzzles/gate");
    if (!res.ok) return { blocked: false, pending: 0 };
    const data = (await res.json()) as { blocked?: boolean; pending?: number };
    return {
      blocked: Boolean(data.blocked),
      pending: Number(data.pending ?? 0),
    };
  } catch {
    return { blocked: false, pending: 0 };
  }
}

async function gameAlreadyInQueue(pgn: string): Promise<boolean> {
  try {
    const gameId = await gameIdFromPgn(pgn);
    const res = await authFetch(
      `/api/chess/game-puzzles?gameId=${encodeURIComponent(gameId)}&limit=1`,
    );
    if (!res.ok) return false;
    const data = (await res.json()) as { total?: number };
    return (data.total ?? 0) > 0;
  } catch {
    return false;
  }
}

async function analyzeAndExtractGame(
  game: ChessComGame,
  chessUsername: string,
  onProgress?: (progress: number) => void,
): Promise<AutoSyncResult> {
  const gameUrl = game.url?.trim() ?? "";
  if (!game.pgn?.trim()) {
    return { status: "skipped", reason: "no_pgn" };
  }

  try {
    await loadOpenings().catch(() => undefined);

    const parsed = parsePgnToStateTree(game.pgn);
    if (parsed.moveCount === 0) {
      return { status: "error", message: "Latest game has no moves." };
    }

    const rootNode = parsed.rootNode;
    const evaluator = createGameEvaluator(rootNode, parsed.initialFen ?? STARTING_FEN, {
      depth: ANALYSIS_DEPTH,
      multiPv: 2,
      onProgress,
    });

    await evaluator.evaluate();
    getGameAnalysis(rootNode);

    const res = await authFetch("/api/chess/game-puzzles/extract", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pgn: game.pgn,
        initialFen: parsed.initialFen,
        rootNode: stripParents(rootNode),
        sourceUrl: gameUrl || null,
        whiteName: game.whiteName,
        blackName: game.blackName,
        chessUsername,
      }),
    });

    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      return {
        status: "error",
        message: data.error ?? `Extract failed (${res.status})`,
      };
    }

    const out = (await res.json()) as {
      extracted: number;
      inserted: number;
      existed: number;
    };

    markChessGameSynced(gameUrl, game.pgn);

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(CHESS_PUZZLE_PROGRESS_EVENT));
    }

    return {
      status: "done",
      gameUrl,
      extracted: out.extracted ?? 0,
      inserted: out.inserted ?? 0,
      existed: out.existed ?? 0,
    };
  } catch (e) {
    return {
      status: "error",
      message: e instanceof Error ? e.message : String(e),
    };
  }
}

/**
 * Fetch the newest Chess.com game for `username`, analyse it once, and
 * persist trainable positions. Skips if that game URL was already synced.
 */
export async function syncLatestChessComGamePuzzles(opts?: {
  username?: string;
  onProgress?: (progress: number) => void;
  signal?: AbortSignal;
}): Promise<AutoSyncResult> {
  if (activeSync) return activeSync;

  const username = (opts?.username ?? DEFAULT_CHESS_COM_USERNAME).trim().toLowerCase();
  if (!username) {
    return { status: "error", message: "Chess.com username is required." };
  }

  activeSync = (async () => {
    try {
      if (opts?.signal?.aborted) {
        return { status: "skipped", reason: "in_progress" };
      }

      const gate = await fetchGateStatus();
      if (gate.blocked) {
        return {
          status: "skipped",
          reason: "pending_puzzles",
          pending: gate.pending,
        };
      }

      const latest = await fetchLatestChessComGame(username, opts?.signal);
      if (!latest) return { status: "skipped", reason: "no_game" };

      const gameUrl = latest.url?.trim() ?? "";
      if (await isChessGameSynced(gameUrl, latest.pgn)) {
        return { status: "skipped", reason: "already_synced" };
      }

      if (await gameAlreadyInQueue(latest.pgn)) {
        markChessGameSynced(gameUrl, latest.pgn);
        return { status: "skipped", reason: "already_synced" };
      }

      return await analyzeAndExtractGame(latest, username, opts?.onProgress);
    } finally {
      activeSync = null;
    }
  })();

  return activeSync;
}
