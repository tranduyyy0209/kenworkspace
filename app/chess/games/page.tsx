"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Loader2, Trophy, X as XIcon } from "lucide-react";
import { authFetch, useAuth } from "@/lib/auth-context";
import {
  CHESS_PUZZLE_PROGRESS_EVENT,
  GAME_PUZZLES_PAGE_SIZE,
  writeGamePuzzleNav,
} from "@/lib/chess/game-puzzle-nav";
import { ChessListPage } from "@/components/chess/chess-list-page";
import { useChessI18n } from "@/hooks/use-chess-i18n";
import { useAutoSyncGamePuzzles } from "@/hooks/use-auto-sync-game-puzzles";
import { DEFAULT_CHESS_COM_USERNAME } from "@/lib/chess/game-puzzle-auto-sync";
import { formatSwingHuman } from "@/lib/chess/game-puzzle-lesson";

/** One-time client flag: legacy manual-extract backlog was cleared. */
const GAME_PUZZLES_RESET_KEY = "ken_chess_gp_reset_auto_v1";
const SYNCED_URLS_KEY = "ken_chess_synced_game_urls_v1";
const SYNCED_GAME_IDS_KEY = "ken_chess_synced_game_ids_v1";

/**
 * /chess/games — list view for puzzles extracted from my analysed games.
 *
 * Reuses no UI from /chess/puzzles intentionally: the filter shape is
 * different (no Lichess themes / openings / difficulty buckets — those
 * don't apply to game-derived puzzles) and the cards surface different
 * labels (Δ swing instead of Lichess rating). Same grid + pagination
 * pattern though.
 */

interface GamePuzzleItem {
  id: string;
  fen: string;
  moves: string[];
  rating: number;        // = swingCp; we render it as Δ in the card
  themes: string[];
  level: string;
  swingCp: number;
  classification: "mistake" | "blunder";
  gameId: string;
  fullmove: number;
  whiteName: string | null;
  blackName: string | null;
}

interface ListResponse {
  items: GamePuzzleItem[];
  total: number;
  hasMore: boolean;
}

function GamesPageInner() {
  const router = useRouter();
  const { ct, ctf } = useChessI18n();
  const sp = useSearchParams();
  const initial = {
    classification:
      (sp.get("classification") as "mistake" | "blunder" | null) ?? null,
    gameId: sp.get("gameId") ?? null,
    sort: (sp.get("sort") as "newest" | "hardest" | "easiest" | "random") ?? "newest",
    page: Math.max(1, parseInt(sp.get("page") ?? "1", 10) || 1),
  };

  const [classification, setClassification] = useState<
    "mistake" | "blunder" | null
  >(initial.classification);
  const [gameId, setGameId] = useState<string | null>(initial.gameId);
  const [sort, setSort] = useState(initial.sort);
  const [page, setPage] = useState(initial.page);
  const [items, setItems] = useState<GamePuzzleItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [progressSignal, setProgressSignal] = useState(0);
  const [purgeDone, setPurgeDone] = useState(false);
  const { user, isLoading: authLoading } = useAuth();
  const { syncing, progress, result: syncResult } = useAutoSyncGamePuzzles({
    enabled: purgeDone,
  });

  // One-time wipe of puzzles saved via manual Analysis extract; auto-sync
  // repopulates from the latest Chess.com game only.
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setPurgeDone(true);
      return;
    }
    if (typeof window !== "undefined" && localStorage.getItem(GAME_PUZZLES_RESET_KEY)) {
      setPurgeDone(true);
      return;
    }

    let alive = true;
    void authFetch("/api/chess/game-puzzles", { method: "DELETE" })
      .then(() => {
        if (!alive || typeof window === "undefined") return;
        localStorage.setItem(GAME_PUZZLES_RESET_KEY, "1");
        localStorage.removeItem(SYNCED_URLS_KEY);
        localStorage.removeItem(SYNCED_GAME_IDS_KEY);
        setProgressSignal((n) => n + 1);
      })
      .catch(() => {
        /* still allow auto-sync */
      })
      .finally(() => {
        if (alive) setPurgeDone(true);
      });

    return () => {
      alive = false;
    };
  }, [user, authLoading]);

  useEffect(() => {
    if (syncResult?.status === "done") {
      setProgressSignal((n) => n + 1);
    }
  }, [syncResult]);

  useEffect(() => {
    const bump = () => setProgressSignal((n) => n + 1);
    window.addEventListener(CHESS_PUZZLE_PROGRESS_EVENT, bump);
    return () => window.removeEventListener(CHESS_PUZZLE_PROGRESS_EVENT, bump);
  }, []);

  // Push state to URL on change so deep-links work.
  useEffect(() => {
    const p = new URLSearchParams();
    if (classification) p.set("classification", classification);
    if (gameId) p.set("gameId", gameId);
    if (sort !== "newest") p.set("sort", sort);
    if (page !== 1) p.set("page", String(page));
    const qs = p.toString();
    router.replace(`/chess/games${qs ? `?${qs}` : ""}`, { scroll: false });
  }, [classification, gameId, sort, page, router]);

  // Fetch the list whenever a filter changes.
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    const p = new URLSearchParams({
      sort,
      limit: String(GAME_PUZZLES_PAGE_SIZE),
      offset: String((page - 1) * GAME_PUZZLES_PAGE_SIZE),
    });
    if (classification) p.set("classification", classification);
    if (gameId) p.set("gameId", gameId);
    authFetch(`/api/chess/game-puzzles?${p}`)
      .then(async (r) => {
        const data = (await r.json()) as
          | (ListResponse & { items?: GamePuzzleItem[] })
          | { error?: string };
        if (!alive) return;
        if (!r.ok || "error" in data) {
          setError((data as { error?: string }).error ?? ct("chessGamesLoadError"));
          setItems([]);
          setTotal(0);
        } else {
          const raw = (data as ListResponse).items ?? [];
          setItems(raw);
          setTotal((data as ListResponse).total);
        }
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [classification, gameId, sort, page, progressSignal]);

  const totalPages = Math.max(1, Math.ceil(total / GAME_PUZZLES_PAGE_SIZE) || 1);
  const safePage = Math.min(page, totalPages);
  const rangeStart = total === 0 ? 0 : (safePage - 1) * GAME_PUZZLES_PAGE_SIZE + 1;
  const rangeEnd = total === 0 ? 0 : Math.min(safePage * GAME_PUZZLES_PAGE_SIZE, total);

  return (
    <ChessListPage className="gap-4 py-4 sm:py-6">
      {/* Slim header */}
      <div className="flex items-center gap-2">
        <Link
          href="/chess"
          className="text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
          aria-label={ct("chessStudiesBackToChess")}
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <h1 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          {ct("chessGamesTitle")}
        </h1>
        <span className="font-mono text-[11px] text-zinc-400">
          ({total.toLocaleString()})
        </span>
        <Link
          href="/chess/stats"
          className="ml-auto inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          <Trophy className="h-3.5 w-3.5" /> {ct("chessStats")}
        </Link>
      </div>

      {syncing ? (
        <p className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800/50 dark:text-zinc-300">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
          {ctf("chessGamesSyncing", {
            username: DEFAULT_CHESS_COM_USERNAME,
            percent: Math.round(progress * 100),
          })}
        </p>
      ) : syncResult?.status === "skipped" &&
        syncResult.reason === "pending_puzzles" ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          {ctf("chessGamesSyncPending", {
            count: syncResult.pending ?? total,
            s: (syncResult.pending ?? total) === 1 ? "" : "s",
          })}
        </p>
      ) : syncResult?.status === "done" && syncResult.inserted > 0 ? (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
          {ctf("chessGamesSyncAdded", {
            count: syncResult.inserted,
            s: syncResult.inserted === 1 ? "" : "s",
          })}
        </p>
      ) : null}

      {/* Filter row — classification + sort. No theme/opening sidebar:
           game puzzles don't share the Lichess theme catalogue. */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-700 dark:bg-zinc-800/80">
          {(
            [
              { id: null, label: ct("chessAll") },
              { id: "mistake", label: ct("chessMistakes") },
              { id: "blunder", label: ct("chessBlunders") },
            ] as const
          ).map((opt) => (
            <button
              key={opt.label}
              type="button"
              onClick={() => {
                setClassification(opt.id);
                setPage(1);
              }}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                classification === opt.id
                  ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-100"
                  : "text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <select
          value={sort}
          onChange={(e) => {
            setSort(e.target.value as typeof sort);
            setPage(1);
          }}
          className="shrink-0 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-800 focus:outline-none focus:ring-2 focus:ring-zinc-200 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
        >
          <option value="newest">{ct("chessGamesSortNewest")}</option>
          <option value="hardest">{ct("chessGamesSortHardest")}</option>
          <option value="easiest">{ct("chessGamesSortEasiest")}</option>
          <option value="random">{ct("chessGamesSortRandom")}</option>
        </select>
        {gameId ? (
          <button
            type="button"
            onClick={() => {
              setGameId(null);
              setPage(1);
            }}
            className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-700 hover:bg-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:hover:bg-sky-900/50"
          >
            {ctf("chessGamesSingleGame", { gameId })}
            <XIcon className="h-3 w-3" />
          </button>
        ) : null}
      </div>

      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        {loading && total === 0
          ? ct("chessLoading")
          : total === 0
            ? ct("chessGamesEmpty")
            : ctf("chessGamesShowingRange", {
                start: rangeStart.toLocaleString(),
                end: rangeEnd.toLocaleString(),
                total: total.toLocaleString(),
                page: safePage,
                totalPages,
              })}
      </p>

      {error ? (
        <p className="rounded-md bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </p>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {items.map((p) => (
          <GamePuzzleCard
            key={p.id}
            puzzle={p}
            onOpen={(id) => {
              const idx = items.findIndex((x) => x.id === id);
              writeGamePuzzleNav({
                classification,
                gameId,
                sort,
                page: safePage,
                index: idx >= 0 ? idx : 0,
                pageItems: items.map((i) => ({ id: i.id })),
                total,
              });
              router.push(`/chess/puzzles/${encodeURIComponent(id)}`);
            }}
          />
        ))}
        {loading && items.length === 0 && (
          <div className="col-span-full flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
          </div>
        )}
      </div>

      {total > 0 && (
        <div className="mt-2 flex items-center justify-center gap-2">
          <button
            type="button"
            disabled={safePage <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded-lg border border-zinc-200 px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-40 dark:border-zinc-600 dark:text-zinc-200"
          >
            {ct("chessGamesPrevious")}
          </button>
          <span className="font-mono text-sm text-zinc-600 dark:text-zinc-300">
            {ctf("chessPuzzlesPageOf", { page: safePage, total: totalPages })}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages || loading}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="rounded-lg border border-zinc-200 px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-40 dark:border-zinc-600 dark:text-zinc-200"
          >
            {ct("chessNext")}
          </button>
        </div>
      )}
    </ChessListPage>
  );
}

function GamePuzzleCard({
  puzzle,
  onOpen,
}: {
  puzzle: GamePuzzleItem;
  onOpen: (id: string) => void;
}) {
  const { ct, ctf } = useChessI18n();

  return (
    <button
      type="button"
      onClick={() => onOpen(puzzle.id)}
      className="group flex min-h-[120px] flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-3 text-left transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md dark:border-zinc-700 dark:bg-zinc-900"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-sm font-semibold leading-snug text-zinc-800 dark:text-zinc-100">
          {formatSwingHuman(
            puzzle.swingCp,
            null,
            null,
          )}
        </span>
        <div className="flex shrink-0 items-center gap-1">
        <span
          className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
            puzzle.classification === "blunder"
              ? "bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-300"
              : "bg-orange-100 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300"
          }`}
        >
          {puzzle.classification === "blunder"
            ? ct("chessGamesBlunderLabel")
            : ct("chessGamesMistakeLabel")}
        </span>
        </div>
      </div>
      <p className="text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">
        {ctf("chessGamesVs", {
          white: puzzle.whiteName ?? "?",
          black: puzzle.blackName ?? "?",
        })}{" "}
        · {ctf("chessGamesMove", { n: puzzle.fullmove })}
      </p>
      {puzzle.themes.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {puzzle.themes.slice(0, 3).map((t) => (
            <span
              key={t}
              className="rounded-full bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
            >
              {t}
            </span>
          ))}
        </div>
      )}
    </button>
  );
}

export default function GamesPage() {
  // useSearchParams forces a Suspense boundary in app router.
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 items-center justify-center p-8">
          <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
        </div>
      }
    >
      <GamesPageInner />
    </Suspense>
  );
}

