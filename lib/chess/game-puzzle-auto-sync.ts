/**
 * Sync trainable positions from every new Chess.com game (not only the latest).
 * Runs Stockfish in-browser, then POSTs to /api/chess/game-puzzles/extract.
 */

import { authFetch } from "@/lib/auth-context";
import { createGameEvaluator } from "@/lib/chess/analysis/evaluate";
import { parsePgnToStateTree } from "@/lib/chess/analysis/pgn-to-tree";
import { stripParents } from "@/lib/chess/analysis/persistence";
import {
  fetchChessComArchives,
  fetchChessComGames,
  type ChessComGame,
} from "@/lib/chess/analysis/chess-com";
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
      reason: "already_synced" | "no_game" | "no_pgn" | "in_progress";
    }
  | {
      status: "done";
      gameUrl: string;
      extracted: number;
      inserted: number;
      existed: number;
      tacticsInserted?: number;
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

async function analyzeAndExtractGame(
  game: ChessComGame,
  chessUsername: string,
  onProgress?: (progress: number) => void,
  /** "tactics": the game already gave its Mistake Puzzles; only refresh tactics. */
  mode: "all" | "tactics" = "all",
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
        mode,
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
      tacticsInserted?: number;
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
      tacticsInserted: out.tacticsInserted ?? 0,
    };
  } catch (e) {
    return {
      status: "error",
      message: e instanceof Error ? e.message : String(e),
    };
  }
}

/** Max games analysed per run — keeps one run to a few minutes. */
export const MAX_GAMES_PER_SYNC = 10;
/** How many archive months to scan back for unsynced games. */
const SYNC_MONTHS_BACK = 2;

export type SyncProgress = {
  /** Which run this is: "Load new games" or "Analyze last 100 games". */
  kind?: "new" | "recent" | "single";
  /** 1-based index of the game being analysed. */
  current: number;
  total: number;
  /** 0..1 progress of the current game's engine analysis. */
  percent: number;
};

export type SyncRunResult =
  | {
      status: "done";
      gamesAnalyzed: number;
      inserted: number;
      /** Unsynced games still waiting (beyond MAX_GAMES_PER_SYNC). */
      remaining: number;
      errors: string[];
    }
  | { status: "error"; message: string };

// Shared run state: one sync at a time, observable by any mounted
// component. A component unmounting never cancels the run — that used to
// abort the shared promise (React StrictMode runs effects twice in dev),
// so the second caller received an aborted run and nothing synced.
let activeRun: Promise<SyncRunResult> | null = null;
const progressListeners = new Set<(p: SyncProgress | null) => void>();
let lastProgress: SyncProgress | null = null;

function emitProgress(p: SyncProgress | null) {
  lastProgress = p;
  for (const fn of progressListeners) fn(p);
}

export function subscribeSyncProgress(
  fn: (p: SyncProgress | null) => void,
): () => void {
  progressListeners.add(fn);
  fn(lastProgress);
  return () => progressListeners.delete(fn);
}

export function isSyncRunning(): boolean {
  return activeRun !== null;
}

/**
 * Games played after the newest already-synced game, oldest first, so a
 * capped run followed by another click continues where it stopped.
 * Older backlog is ignored on purpose: "Load new games" means new games.
 * With no synced game at all (first run / new browser), seeds with only
 * the newest MAX_GAMES_PER_SYNC games.
 */
/** Ask the server which of these game ids were already analysed. */
async function fetchServerSyncedIds(gameIds: string[]): Promise<Set<string>> {
  if (gameIds.length === 0) return new Set();
  const res = await authFetch("/api/chess/game-puzzles/synced", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ check: gameIds }),
  });
  if (!res.ok) throw new Error(`Could not check synced games (${res.status})`);
  const data = (await res.json()) as { synced?: string[] };
  return new Set(data.synced ?? []);
}

/** Copy markers that only exist in this browser up to the server. */
async function uploadLocalSyncMarkers(
  games: { gameId: string; sourceUrl: string | null }[],
): Promise<void> {
  if (games.length === 0) return;
  try {
    await authFetch("/api/chess/game-puzzles/synced", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mark: games }),
    });
  } catch {
    /* best effort */
  }
}

/**
 * Games played after the newest already-synced game, oldest first, so a
 * capped run followed by another click continues where it stopped.
 * "Synced" = known to the server (chess_synced_games / chess_game_puzzles)
 * or to this browser's localStorage. Older backlog is ignored on purpose:
 * "Load new games" means new games. With no synced game at all (first run),
 * seeds with only the newest MAX_GAMES_PER_SYNC games.
 */
async function listUnsyncedGames(username: string): Promise<ChessComGame[]> {
  const archives = await fetchChessComArchives(username);
  const months = archives.slice(-SYNC_MONTHS_BACK).reverse(); // newest first
  const newerThanSynced: ChessComGame[] = [];
  for (const { year, month } of months) {
    const games = (await fetchChessComGames(username, year, month)) // newest first
      .filter((g) => g.rules === "chess" && !!g.pgn?.trim());
    const ids = await Promise.all(games.map((g) => gameIdFromPgn(g.pgn)));
    const serverSynced = await fetchServerSyncedIds(ids);

    const localOnly: { gameId: string; sourceUrl: string | null }[] = [];
    let stopAt = -1;
    for (let i = 0; i < games.length; i++) {
      const g = games[i]!;
      const id = ids[i]!;
      const onServer = serverSynced.has(id);
      const onLocal = !onServer && (await isChessGameSynced(g.url?.trim() ?? "", g.pgn));
      if (onLocal) localOnly.push({ gameId: id, sourceUrl: g.url?.trim() || null });
      if ((onServer || onLocal) && stopAt < 0) stopAt = i;
    }
    void uploadLocalSyncMarkers(localOnly);

    if (stopAt >= 0) {
      newerThanSynced.push(...games.slice(0, stopAt));
      return newerThanSynced.reverse();
    }
    newerThanSynced.push(...games);
  }
  return newerThanSynced.slice(0, MAX_GAMES_PER_SYNC).reverse();
}

/**
 * Analyse the Chess.com games played since the last sync (up to
 * MAX_GAMES_PER_SYNC per run, oldest first) and persist trainable
 * positions.
 * Concurrent callers share the same run.
 */
export function syncNewChessComGamePuzzles(opts?: {
  username?: string;
}): Promise<SyncRunResult> {
  if (activeRun) return activeRun;

  const username = (opts?.username ?? DEFAULT_CHESS_COM_USERNAME).trim().toLowerCase();
  if (!username) {
    return Promise.resolve({ status: "error", message: "Chess.com username is required." });
  }

  activeRun = (async (): Promise<SyncRunResult> => {
    try {
      const pending = await listUnsyncedGames(username);
      const batch = pending.slice(0, MAX_GAMES_PER_SYNC);
      let inserted = 0;
      let gamesAnalyzed = 0;
      const errors: string[] = [];

      for (let i = 0; i < batch.length; i++) {
        const game = batch[i]!;
        emitProgress({ current: i + 1, total: batch.length, percent: 0 });

        const out = await analyzeAndExtractGame(game, username, (percent) =>
          emitProgress({ current: i + 1, total: batch.length, percent }),
        );
        if (out.status === "done") {
          gamesAnalyzed++;
          inserted += out.inserted;
        } else if (out.status === "error") {
          errors.push(out.message);
        }
      }

      return {
        status: "done",
        gamesAnalyzed,
        inserted,
        remaining: Math.max(0, pending.length - batch.length),
        errors,
      };
    } catch (e) {
      return { status: "error", message: e instanceof Error ? e.message : String(e) };
    } finally {
      emitProgress(null);
      activeRun = null;
    }
  })();

  return activeRun;
}

/** How many recent games "Analyze last 100 games" covers. */
export const RECENT_GAMES_FOR_TACTICS = 100;

let cancelRequested = false;

/** Stop the running sync after the game currently being analysed. */
export function cancelSync(): void {
  if (activeRun) cancelRequested = true;
}

async function fetchTacticsSyncedIds(gameIds: string[]): Promise<Set<string>> {
  if (gameIds.length === 0) return new Set();
  const res = await authFetch("/api/chess/game-puzzles/synced", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ checkTactics: gameIds }),
  });
  const data = (await res.json().catch(() => ({}))) as { synced?: string[]; error?: string };
  if (!res.ok) throw new Error(data.error ?? `Could not check analysed games (${res.status})`);
  return new Set(data.synced ?? []);
}

/**
 * "Analyze last 100 games": every one of the newest RECENT_GAMES_FOR_TACTICS
 * standard games whose tactics were not extracted yet, newest first. Games
 * never analysed also give their Mistake Puzzles; games analysed before
 * only refresh Tactics from my games. Each finished game is marked on the
 * server, so a stopped run continues where it left off.
 */
export function syncRecentGamesForTactics(opts?: {
  username?: string;
  count?: number;
}): Promise<SyncRunResult> {
  if (activeRun) return activeRun;
  const username = (opts?.username ?? DEFAULT_CHESS_COM_USERNAME).trim().toLowerCase();
  const count = opts?.count ?? RECENT_GAMES_FOR_TACTICS;
  cancelRequested = false;

  activeRun = (async (): Promise<SyncRunResult> => {
    try {
      const archives = await fetchChessComArchives(username);
      const recent: ChessComGame[] = [];
      for (const { year, month } of [...archives].reverse()) {
        const games = (await fetchChessComGames(username, year, month)) // newest first
          .filter((g) => g.rules === "chess" && !!g.pgn?.trim());
        recent.push(...games);
        if (recent.length >= count) break;
      }
      const games = recent.slice(0, count);
      const ids = await Promise.all(games.map((g) => gameIdFromPgn(g.pgn)));
      const [tacticsDone, puzzlesDone] = await Promise.all([
        fetchTacticsSyncedIds(ids),
        fetchServerSyncedIds(ids),
      ]);
      const pending = games
        .map((g, i) => ({ g, id: ids[i]! }))
        .filter((x) => !tacticsDone.has(x.id));

      let inserted = 0;
      let gamesAnalyzed = 0;
      const errors: string[] = [];
      for (let i = 0; i < pending.length; i++) {
        if (cancelRequested) break;
        const { g, id } = pending[i]!;
        const mode = puzzlesDone.has(id) ? "tactics" : "all";
        emitProgress({ kind: "recent", current: i + 1, total: pending.length, percent: 0 });
        const out = await analyzeAndExtractGame(
          g,
          username,
          (percent) => emitProgress({ kind: "recent", current: i + 1, total: pending.length, percent }),
          mode,
        );
        if (out.status === "done") {
          gamesAnalyzed++;
          inserted += out.tacticsInserted ?? 0;
        } else if (out.status === "error") {
          errors.push(out.message);
        }
      }
      return {
        status: "done",
        gamesAnalyzed,
        inserted,
        remaining: Math.max(0, pending.length - gamesAnalyzed - errors.length),
        errors,
      };
    } catch (e) {
      return { status: "error", message: e instanceof Error ? e.message : String(e) };
    } finally {
      cancelRequested = false;
      emitProgress(null);
      activeRun = null;
    }
  })();
  return activeRun;
}

/** How many archive months to search for a pasted game link. */
const FIND_GAME_MONTHS_BACK = 24;

/** Chess.com game id from a pasted link (…/game/live/188794093078). */
function chessComGameIdFromLink(input: string): string | null {
  const m = input.match(/chess\.com\/(?:analysis\/)?game\/(?:live|daily)\/(\d+)/i) ?? input.match(/^\s*(\d{6,})\s*$/);
  return m?.[1] ?? null;
}

function pgnHeader(pgn: string, key: string): string {
  return pgn.match(new RegExp(`\\[${key} "([^"]*)"\\]`))?.[1] ?? "";
}

/**
 * Resolve what the user pasted — a Chess.com game link or a PGN — to a
 * game. A link is looked up in the player's monthly archives, newest first.
 */
async function resolvePastedGame(input: string, username: string): Promise<ChessComGame> {
  const text = input.trim();
  if (/\[Event |^\s*1\.\s/m.test(text)) {
    return {
      url: pgnHeader(text, "Link"),
      pgn: text,
      whiteName: pgnHeader(text, "White") || "White",
      blackName: pgnHeader(text, "Black") || "Black",
      whiteResult: "unknown" as ChessComGame["whiteResult"],
      blackResult: "unknown" as ChessComGame["blackResult"],
      endTime: 0,
      timeClass: "",
      rules: "chess",
    };
  }
  const id = chessComGameIdFromLink(text);
  if (!id) throw new Error("NOT_A_GAME_LINK");
  const archives = await fetchChessComArchives(username);
  for (const { year, month } of [...archives].reverse().slice(0, FIND_GAME_MONTHS_BACK)) {
    const hit = (await fetchChessComGames(username, year, month)).find((g) =>
      (g.url ?? "").replace(/\/+$/, "").endsWith(`/${id}`),
    );
    if (hit?.pgn) return hit;
  }
  throw new Error("GAME_NOT_FOUND");
}

/**
 * Manual "Re-analyse this game": analyse a pasted game link / PGN and add
 * its trainable positions even if the game was analysed before (with an
 * older filter, or from a saved Game Analysis that never extracted).
 */
export function reanalyzePastedGame(
  input: string,
  opts?: { username?: string },
): Promise<SyncRunResult> {
  if (activeRun) return activeRun;
  const username = (opts?.username ?? DEFAULT_CHESS_COM_USERNAME).trim().toLowerCase();
  activeRun = (async (): Promise<SyncRunResult> => {
    try {
      const game = await resolvePastedGame(input, username);
      emitProgress({ kind: "single", current: 1, total: 1, percent: 0 });
      const out = await analyzeAndExtractGame(game, username, (percent) =>
        emitProgress({ kind: "single", current: 1, total: 1, percent }),
      );
      if (out.status === "error") return { status: "error", message: out.message };
      if (out.status === "skipped") return { status: "error", message: out.reason };
      return { status: "done", gamesAnalyzed: 1, inserted: out.inserted, remaining: 0, errors: [] };
    } catch (e) {
      return { status: "error", message: e instanceof Error ? e.message : String(e) };
    } finally {
      emitProgress(null);
      activeRun = null;
    }
  })();
  return activeRun;
}
