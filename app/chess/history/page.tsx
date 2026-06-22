"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft, Calendar, ChevronLeft, ChevronRight, Clock,
  Filter, Gamepad2, RefreshCw, Target, Trophy,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { getGameHistory, type GameHistoryItem } from "@/lib/chess-storage";
import { ChessListPage } from "@/components/chess/chess-list-page";
import { useChessI18n } from "@/hooks/use-chess-i18n";
import { GameReview } from "../game-review";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function relativeDate(
  ct: (k: import("@/lib/chess/chess-i18n").ChessTranslationKey) => string,
  iso: string,
): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(mins / 60);
  const days = Math.floor(hours / 24);
  if (mins < 1) return ct("chessJustNow");
  if (mins < 60) return ct("chessMinutesAgo").replace("{n}", String(mins));
  if (hours < 24) return ct("chessHoursAgo").replace("{n}", String(hours));
  if (days < 7) return ct("chessDaysAgo").replace("{n}", String(days));
  return new Date(iso).toLocaleDateString();
}

function formatDuration(secs: number | null): string {
  if (secs == null) return "–";
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function pct(n: number | null): string {
  if (n == null) return "–";
  return `${Math.round(n)}%`;
}

// ─── Types ────────────────────────────────────────────────────────────────────

type ResultFilter = "all" | "win" | "loss" | "draw";

const RESULT_FILTER_KEYS = {
  all: "chessHistoryFilterAll",
  win: "chessHistoryFilterWin",
  loss: "chessHistoryFilterLoss",
  draw: "chessHistoryFilterDraw",
} as const;

function resultBadge(
  ct: (k: import("@/lib/chess/chess-i18n").ChessTranslationKey) => string,
  result: string,
): { label: string; cls: string } | null {
  const map: Record<string, { labelKey: import("@/lib/chess/chess-i18n").ChessTranslationKey; cls: string }> = {
    win: { labelKey: "chessComResultWin", cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400" },
    loss: { labelKey: "chessComResultLoss", cls: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400" },
    draw: { labelKey: "chessComResultDraw", cls: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400" },
  };
  const b = map[result];
  return b ? { label: ct(b.labelKey), cls: b.cls } : null;
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function ChessHistoryPage() {
  const { user } = useAuth();
  const { ct, ctf } = useChessI18n();

  const [items, setItems]           = useState<GameHistoryItem[]>([]);
  const [total, setTotal]           = useState(0);
  const [loading, setLoading]       = useState(false);
  const [loadError, setLoadError]   = useState<string | null>(null);
  const [page, setPage]             = useState(0);
  const [resultFilter, setResultFilter] = useState<ResultFilter>("all");
  const [tcFilter, setTcFilter]     = useState("");
  const [reviewGame, setReviewGame] = useState<GameHistoryItem | null>(null);

  const LIMIT = 20;
  const abortRef = useRef<AbortController | null>(null);

  const load = useCallback(async (pg: number, rf: ResultFilter, tc: string) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await getGameHistory({
        result: rf,
        timeControl: tc || undefined,
        limit: LIMIT,
        offset: pg * LIMIT,
      });
      if (!ctrl.signal.aborted) {
        setItems(data.items);
        setTotal(data.total);
      }
    } catch {
      if (!ctrl.signal.aborted) {
        setLoadError(ct("chessHistoryLoadError"));
      }
    } finally {
      if (!ctrl.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) load(page, resultFilter, tcFilter);
  }, [user, page, resultFilter, tcFilter, load]);

  // ── Summary stats (computed from loaded items) ────────────────────────────
  const wins   = items.filter((g) => g.result === "win").length;
  const losses = items.filter((g) => g.result === "loss").length;
  const draws  = items.filter((g) => g.result === "draw").length;
  const totalLoaded = wins + losses + draws;
  const winRate = totalLoaded > 0 ? Math.round((wins / totalLoaded) * 100) : null;

  const accuracies = items
    .map((g) => g.myColor === "white" ? g.whiteAccuracy : g.blackAccuracy)
    .filter((a): a is number => a != null);
  const avgAccuracy = accuracies.length > 0
    ? Math.round(accuracies.reduce((s, a) => s + a, 0) / accuracies.length)
    : null;

  const totalPages = Math.ceil(total / LIMIT);

  if (!user) {
    return (
      <div className="flex min-h-full items-center justify-center p-8 text-zinc-500">
        {ct("chessHistorySignIn")}
      </div>
    );
  }

  // Review overlay
  if (reviewGame) {
    return (
      <GameReview
        pgn={reviewGame.pgn}
        gameId={reviewGame.id}
        whitePlayer={reviewGame.whitePlayer ?? ct("chessWhite")}
        blackPlayer={reviewGame.blackPlayer ?? ct("chessBlack")}
        onBack={() => setReviewGame(null)}
      />
    );
  }

  return (
    <ChessListPage>
      <div className="flex flex-col gap-4 py-4">
      {/* ── Header ──────────────────────────────────────────────────────────── */}
      <div className="flex shrink-0 items-center gap-3 border-b border-zinc-200 pb-3 dark:border-zinc-800">
        <Link
          href="/chess"
          className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <span className="text-lg font-bold text-zinc-900 dark:text-zinc-100">{ct("chessHistoryTitle")}</span>
        <button
          onClick={() => load(page, resultFilter, tcFilter)}
          style={{ color: "#769656" }}
          className="ml-auto rounded-lg p-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          title={ct("chessHistoryRefresh")}
        >
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>

        {loadError && (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-center dark:border-red-900/40 dark:bg-red-950/30">
            <p className="text-sm font-medium text-red-800 dark:text-red-200">{loadError}</p>
            <button
              type="button"
              onClick={() => user && load(page, resultFilter, tcFilter)}
              style={{ backgroundColor: "#769656" }}
              className="rounded-xl px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:brightness-95"
            >
              {ct("chessRetry")}
            </button>
          </div>
        )}

        {/* ── Summary stats ─────────────────────────────────────────────────── */}
        <div className="grid grid-cols-3 gap-3">
          {[
            {
              label: ct("chessHistoryGames"),
              value: total > 0 ? String(total) : "0",
              Icon: Gamepad2,
            },
            {
              label: ct("chessHistoryWinRate"),
              value: winRate != null ? `${winRate}%` : "–",
              Icon: Trophy,
            },
            {
              label: ct("chessHistoryAvgAccuracy"),
              value: avgAccuracy != null ? `${avgAccuracy}%` : "–",
              Icon: Target,
            },
          ].map(({ label, value, Icon }) => (
            <div
              key={label}
              className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-700 dark:bg-zinc-900"
              style={{ borderLeft: "3px solid #769656" }}
            >
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
                style={{ backgroundColor: "rgba(118,150,86,0.12)" }}
              >
                <Icon className="h-5 w-5" style={{ color: "#769656" }} aria-hidden />
              </div>
              <div className="min-w-0">
                <p className="text-2xl font-black tabular-nums leading-none text-zinc-900 dark:text-zinc-100">
                  {value}
                </p>
                <p className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  {label}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* ── Win/loss bar ──────────────────────────────────────────────────── */}
        {totalLoaded > 0 && (
          <div className="flex items-center gap-2">
            <div className="flex h-2 flex-1 overflow-hidden rounded-full">
              <div className="bg-emerald-500 transition-all" style={{ width: `${(wins / totalLoaded) * 100}%` }} />
              <div className="bg-zinc-400 dark:bg-zinc-600 transition-all" style={{ width: `${(draws / totalLoaded) * 100}%` }} />
              <div className="bg-red-500 transition-all" style={{ width: `${(losses / totalLoaded) * 100}%` }} />
            </div>
            <span className="shrink-0 text-[10px] text-zinc-400">{wins}W {draws}D {losses}L</span>
          </div>
        )}

        {/* ── Filters ───────────────────────────────────────────────────────── */}
        <div className="flex flex-wrap items-center gap-2">
          <Filter className="h-3.5 w-3.5 shrink-0 text-zinc-400" />

          {/* Result filter */}
          <div className="flex rounded-lg border border-zinc-200 bg-white text-xs dark:border-zinc-700 dark:bg-zinc-900">
            {(["all", "win", "loss", "draw"] as ResultFilter[]).map((r) => (
              <button
                key={r}
                onClick={() => { setResultFilter(r); setPage(0); }}
                style={
                  resultFilter === r
                    ? { backgroundColor: "#769656", color: "#ffffff" }
                    : undefined
                }
                className={`px-2.5 py-1.5 capitalize transition first:rounded-l-lg last:rounded-r-lg ${
                  resultFilter === r
                    ? "font-semibold"
                    : "text-zinc-500 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                }`}
              >
                {ct(RESULT_FILTER_KEYS[r])}
              </button>
            ))}
          </div>

          {/* Time control filter */}
          <select
            value={tcFilter}
            onChange={(e) => { setTcFilter(e.target.value); setPage(0); }}
            className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
          >
            <option value="">{ct("chessHistoryAllTimeControls")}</option>
            {["Bullet 1+0", "Blitz 3+2", "Blitz 5+0", "Rapid 10+0", "Unlimited"].map((tc) => (
              <option key={tc} value={tc}>{tc}</option>
            ))}
          </select>
        </div>

        {/* ── Game list ─────────────────────────────────────────────────────── */}
        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-[4.5rem] animate-pulse rounded-xl border border-zinc-100 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/50"
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            filtered={resultFilter !== "all" || !!tcFilter}
            onClearFilters={() => {
              setResultFilter("all");
              setTcFilter("");
              setPage(0);
            }}
          />
        ) : (
          <div className="space-y-2">
            {items.map((game) => (
              <GameRow
                key={game.id}
                game={game}
                onReview={() => setReviewGame(game)}
              />
            ))}
          </div>
        )}

        {/* ── Pagination ────────────────────────────────────────────────────── */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between pt-2">
            <button
              onClick={() => setPage((p) => p - 1)}
              disabled={page === 0}
              className="flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm text-zinc-500 disabled:opacity-40 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> {ct("chessPrev")}
            </button>
            <span className="text-xs text-zinc-400">
              {ctf("chessHistoryPageOf", { page: page + 1, total: totalPages })}
            </span>
            <button
              onClick={() => setPage((p) => p + 1)}
              disabled={page >= totalPages - 1}
              className="flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm text-zinc-500 disabled:opacity-40 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              {ct("chessNext")} <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </ChessListPage>
  );
}

// ─── Game Row ─────────────────────────────────────────────────────────────────

function GameRow({ game, onReview }: { game: GameHistoryItem; onReview: () => void }) {
  const { ct, ctf } = useChessI18n();
  const badge = game.result ? resultBadge(ct, game.result) : null;
  const opponentName = game.myColor === "white"
    ? (game.blackPlayer ?? ct("chessHistoryUnknown"))
    : (game.whitePlayer ?? ct("chessHistoryUnknown"));
  const myAccuracy = game.myColor === "white" ? game.whiteAccuracy : game.blackAccuracy;
  const myPiece = game.myColor === "white" ? "♔" : "♚";

  return (
    <button
      onClick={onReview}
      className="group w-full rounded-xl border border-zinc-200 bg-white p-3.5 text-left transition hover:border-zinc-300 hover:shadow-sm dark:border-zinc-700 dark:bg-zinc-900 dark:hover:border-zinc-600"
    >
      {/* Mobile layout: stacked */}
      <div className="flex items-start gap-3">
        {/* Result badge */}
        <div className="flex flex-col items-center gap-1">
          {badge ? (
            <span className={`rounded-lg px-2 py-0.5 text-xs font-semibold ${badge.cls}`}>
              {badge.label}
            </span>
          ) : (
            <span className="rounded-lg bg-zinc-100 px-2 py-0.5 text-xs text-zinc-400 dark:bg-zinc-800">–</span>
          )}
          <span className="text-base">{myPiece}</span>
        </div>

        {/* Main info */}
        <div className="flex flex-1 min-w-0 flex-col gap-1">
          <div className="flex items-baseline gap-2">
            <p className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
              {ct("chessHistoryVs")} {opponentName}
            </p>
            {myAccuracy != null && (
              <span className="shrink-0 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                {ctf("chessHistoryAccuracy", { n: Math.round(myAccuracy) })}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-zinc-400">
            {game.timeControl && (
              <span className="flex items-center gap-0.5">
                <Clock className="h-3 w-3" /> {game.timeControl}
              </span>
            )}
            {game.durationSeconds != null && (
              <span>{formatDuration(game.durationSeconds)}</span>
            )}
            <span className="flex items-center gap-0.5">
              <Calendar className="h-3 w-3" /> {relativeDate(ct, game.createdAt)}
            </span>
          </div>
        </div>

        {/* Review icon */}
        <Trophy className="h-4 w-4 shrink-0 text-zinc-300 transition group-hover:text-amber-500 dark:text-zinc-600" />
      </div>
    </button>
  );
}

// ─── Empty State ──────────────────────────────────────────────────────────────

function EmptyState({
  filtered,
  onClearFilters,
}: {
  filtered: boolean;
  onClearFilters: () => void;
}) {
  const { ct } = useChessI18n();
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 py-20 text-center">
      <div
        className="flex items-center justify-center rounded-full"
        style={{
          width: 64,
          height: 64,
          backgroundColor: "rgba(118,150,86,0.12)",
          fontSize: 38,
          color: "#769656",
          lineHeight: 1,
        }}
        aria-hidden
      >
        ♟
      </div>
      <p className="text-lg font-bold text-zinc-800 dark:text-zinc-200">
        {filtered ? ct("chessHistoryNoGamesFiltered") : ct("chessHistoryNoGames")}
      </p>
      <p className="max-w-xs text-sm text-zinc-500 dark:text-zinc-400">
        {filtered ? ct("chessHistoryFilteredHint") : ct("chessHistoryEmptyHint")}
      </p>
      {filtered ? (
        <button
          type="button"
          onClick={onClearFilters}
          style={{ backgroundColor: "#769656" }}
          className="mt-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-95"
        >
          {ct("chessHistoryClearFilters")}
        </button>
      ) : (
        <Link
          href="/chess"
          style={{ backgroundColor: "#769656" }}
          className="mt-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-95"
        >
          {ct("chessHistoryPlayGame")}
        </Link>
      )}
    </div>
  );
}
