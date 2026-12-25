// Games that Chess.com's public API has not published yet.
//
// The public archive (api.chess.com/pub/.../games/YYYY/MM) lags by hours. The
// site's own endpoints have new games at once: callback/games/extended-archive
// lists them and callback/live/game/{id} gives each one's moves (TCN-encoded)
// and PGN headers. These endpoints are not public, so every failure here just
// yields no extra games.

import { Chess } from "chess.js";

import type { ChessComGame, ChessComResult } from "@/lib/chess/analysis/chess-com";

const UA = "Mozilla/5.0 (compatible; KenWorkspace/1.0)";
const MAX_GAMES = 10;

// Chess.com's TCN alphabet: two characters a move, one per square (a1 = 0).
const TCN = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?{~}(^)[_]@#$,./&-*++=";
const PROMOTIONS = "qnrbkp";

interface TcnMove {
  from: string;
  to: string;
  promotion?: string;
}

function square(index: number): string {
  return "abcdefgh"[index % 8] + String(Math.floor(index / 8) + 1);
}

export function decodeTcn(tcn: string): TcnMove[] {
  const moves: TcnMove[] = [];
  for (let i = 0; i + 1 < tcn.length; i += 2) {
    const from = TCN.indexOf(tcn[i]);
    let to = TCN.indexOf(tcn[i + 1]);
    if (from < 0 || to < 0 || from > 63) throw new Error("bad TCN");
    let promotion: string | undefined;
    if (to > 63) {
      promotion = PROMOTIONS[Math.floor((to - 64) / 3)];
      to = from + (from < 16 ? -8 : 8) + ((to - 1) % 3) - 1;
    }
    moves.push({ from: square(from), to: square(to), promotion });
  }
  return moves;
}

interface ArchiveEntry {
  id?: number;
  isLive?: boolean;
  gameType?: { code?: string };
}

interface LiveGame {
  game?: {
    id?: string | number;
    moveList?: string;
    initialSetup?: string;
    isFinished?: boolean;
    colorOfWinner?: string;
    endTime?: string | number;
    type?: string;
    baseTime1?: string | number; // tenths of a second
    timeIncrement1?: string | number;
    ratingChangeWhite?: string | number;
    ratingChangeBlack?: string | number;
    pgnHeaders?: Record<string, string | number>;
  };
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T | null> {
  try {
    const res = await fetch(url, {
      signal,
      cache: "no-store",
      headers: { "User-Agent": UA, Accept: "application/json" },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/** Chess.com's own split: base + 40 × increment, in seconds. */
function timeClassFor(baseSec: number, incSec: number): string {
  const total = baseSec + 40 * incSec;
  if (total < 180) return "bullet";
  if (total < 600) return "blitz";
  return "rapid";
}

function toGame(data: LiveGame): ChessComGame | null {
  const g = data.game;
  if (!g?.isFinished || !g.moveList) return null;
  const rules = g.type === "chess960" ? "chess960" : g.type === "chess" ? "chess" : null;
  if (!rules) return null;

  const h = g.pgnHeaders ?? {};
  const fen = g.initialSetup || undefined;
  let chess: Chess;
  try {
    chess = new Chess(fen);
    for (const m of decodeTcn(g.moveList)) chess.move(m);
  } catch {
    return null;
  }

  const winner = g.colorOfWinner;
  const whiteResult: ChessComResult = winner === "white" ? "win" : winner === "black" ? "loss" : "draw";
  const blackResult: ChessComResult = winner === "black" ? "win" : winner === "white" ? "loss" : "draw";
  // The headers carry the rating before the game; the public API gives it after.
  const rating = (elo: unknown, change: unknown) =>
    Number.isFinite(Number(elo)) ? Number(elo) + (Number(change) || 0) : undefined;
  const whiteRating = rating(h.WhiteElo, g.ratingChangeWhite);
  const blackRating = rating(h.BlackElo, g.ratingChangeBlack);
  const endTime = Number(g.endTime) || 0;
  const end = new Date(endTime * 1000);
  const ymd = (d: Date) =>
    `${d.getUTCFullYear()}.${String(d.getUTCMonth() + 1).padStart(2, "0")}.${String(d.getUTCDate()).padStart(2, "0")}`;
  const url = `https://www.chess.com/game/live/${g.id}`;

  const headers: [string, string | number | undefined][] = [
    ["Event", h.Event ?? "Live Chess"],
    ["Site", "Chess.com"],
    ["Date", h.Date ?? ymd(end)],
    ["Round", "-"],
    ["White", h.White],
    ["Black", h.Black],
    ["Result", h.Result],
    ["ECO", h.ECO],
    ["WhiteElo", whiteRating],
    ["BlackElo", blackRating],
    ["TimeControl", h.TimeControl],
    ["Termination", h.Termination],
    ["EndDate", ymd(end)],
    ["Link", url],
  ];
  if (fen) headers.push(["SetUp", "1"], ["FEN", fen]);
  for (const [k, v] of headers) if (v !== undefined && v !== "") chess.setHeader(k, String(v));

  return {
    url,
    pgn: chess.pgn(),
    whiteName: String(h.White ?? "White"),
    whiteRating,
    blackName: String(h.Black ?? "Black"),
    blackRating,
    whiteResult,
    blackResult,
    endTime,
    timeClass: timeClassFor((Number(g.baseTime1) || 0) / 10, Number(g.timeIncrement1) || 0),
    rules,
  };
}

/**
 * Live games of `username` with an id above `afterId` (ids grow with time),
 * newest first. Empty when Chess.com's site endpoints fail.
 */
export async function fetchUnpublishedGames(
  username: string,
  afterId: number,
  signal?: AbortSignal,
): Promise<ChessComGame[]> {
  const list = await getJson<{ data?: ArchiveEntry[] }>(
    `https://www.chess.com/callback/games/extended-archive?locale=en&username=${encodeURIComponent(username)}&page=1`,
    signal,
  );
  const ids = (list?.data ?? [])
    .filter((e) => e.isLive && typeof e.id === "number" && e.id > afterId)
    .filter((e) => e.gameType?.code === "chess" || e.gameType?.code === "chess960")
    .map((e) => e.id as number)
    .slice(0, MAX_GAMES);

  const games = await Promise.all(
    ids.map(async (id) => {
      const data = await getJson<LiveGame>(`https://www.chess.com/callback/live/game/${id}`, signal);
      return data ? toGame(data) : null;
    }),
  );
  return games
    .filter((g): g is ChessComGame => !!g)
    .sort((a, b) => b.endTime - a.endTime);
}
