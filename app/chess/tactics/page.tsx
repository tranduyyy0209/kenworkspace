"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Filter,
  Loader2,
  Square,
  Swords,
  X,
} from "lucide-react";
import { authFetch, useAuth } from "@/lib/auth-context";
import { useChessI18n } from "@/hooks/use-chess-i18n";
import { useAutoSyncGamePuzzles } from "@/hooks/use-auto-sync-game-puzzles";
import { CHESS_PUZZLE_PROGRESS_EVENT } from "@/lib/chess/game-puzzle-nav";
import { RECENT_GAMES_FOR_TACTICS } from "@/lib/chess/game-puzzle-auto-sync";
import { CARD_LABEL_ORDER, TACTIC_LABEL_GROUPS, tacticLabel } from "@/lib/chess/tactics/labels";
import {
  TACTICS_PAGE_SIZE,
  tacticsListParams,
  writeTacticsCache,
  writeTacticsNav,
  type TacticsNav,
} from "@/lib/chess/tactics/nav";
import type { ChessTranslationKey } from "@/lib/chess/chess-i18n";
import { TACTIC_RATING_BAND } from "@/lib/chess/tactics/rating";

/**
 * /chess/tactics — Tactics from my games. Same layout as the puzzle
 * library: filter sidebar (drawer on mobile), sticky toolbar, progress bar,
 * card grid.
 */

interface TacticItem {
  id: string;
  fen: string;
  themes: string[];
  owner: "me" | "opp";
  found: boolean;
  solved: boolean;
  fullmove: number;
  whiteName: string | null;
  blackName: string | null;
  mateIn: number | null;
  estRating: number | null;
}

interface ListResponse {
  items: TacticItem[];
  total: number;
  counts: Record<string, number>;
  all: number;
  progress: { solved: number; total: number };
  needsMigration?: boolean;
  error?: string;
}

type GroupId = (typeof TACTIC_LABEL_GROUPS)[number]["id"];

const GROUP_TITLE: Record<GroupId, ChessTranslationKey> = {
  motif: "chessTacticsGroupMotif",
  mate: "chessTacticsGroupMate",
  phase: "chessTacticsGroupPhase",
  length: "chessTacticsGroupLength",
};

/** Chip colour per label group (cards + active-filter pills). */
const GROUP_CHIP: Record<GroupId, string> = {
  motif: "bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
  mate: "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300",
  phase: "bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300",
  length: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300",
};

function groupOf(label: string): GroupId | null {
  return TACTIC_LABEL_GROUPS.find((g) => g.keys.includes(label))?.id ?? null;
}

const segBtn = (on: boolean) =>
  `rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
    on
      ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-100"
      : "text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200"
  }`;

function TacticsPageInner() {
  const router = useRouter();
  const sp = useSearchParams();
  const { ct, ctf, locale } = useChessI18n();
  const { user } = useAuth();
  const { syncing, progress, result: syncResult, syncRecent, cancel } = useAutoSyncGamePuzzles();

  const [themes, setThemes] = useState<string[]>(() => (sp.get("themes") ?? "").split(",").filter(Boolean));
  const [owner, setOwner] = useState<"me" | "opp" | null>(() => {
    const o = sp.get("owner");
    return o === "me" || o === "opp" ? o : null;
  });
  const [status, setStatus] = useState<TacticsNav["status"]>(() => {
    const s = sp.get("status");
    return s === "solved" || s === "all" ? s : "unsolved";
  });
  const [sort, setSort] = useState<TacticsNav["sort"]>(() => {
    const s = sp.get("sort");
    return s === "random" || s === "hardest" ? s : "newest";
  });
  const [band, setBand] = useState<TacticsNav["band"]>(() => (sp.get("band") === "all" ? "all" : "target"));
  const [page, setPage] = useState(() => Math.max(1, Number(sp.get("page")) || 1));
  /** Card highlighted by ↑/↓ (Enter opens it); -1 = none. */
  const [cursor, setCursor] = useState(-1);
  const [data, setData] = useState<ListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [signal, setSignal] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    const p = new URLSearchParams();
    if (themes.length) p.set("themes", themes.join(","));
    if (owner) p.set("owner", owner);
    if (status !== "unsolved") p.set("status", status);
    if (sort !== "newest") p.set("sort", sort);
    if (band !== "target") p.set("band", band);
    if (page !== 1) p.set("page", String(page));
    const qs = p.toString();
    router.replace(`/chess/tactics${qs ? `?${qs}` : ""}`, { scroll: false });
  }, [themes, owner, status, sort, band, page, router]);

  useEffect(() => {
    const bump = () => setSignal((n) => n + 1);
    window.addEventListener(CHESS_PUZZLE_PROGRESS_EVENT, bump);
    return () => window.removeEventListener(CHESS_PUZZLE_PROGRESS_EVENT, bump);
  }, []);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    setLoading(true);
    setError(null);
    authFetch(`/api/chess/tactics?${tacticsListParams({ themes, owner, status, sort, band }, page)}`)
      .then(async (r) => {
        const d = (await r.json()) as ListResponse;
        if (!alive) return;
        if (!r.ok || d.error) setError(d.error ?? `HTTP ${r.status}`);
        else setData(d);
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [user, themes, owner, status, sort, band, page, signal]);

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const counts = data?.counts ?? {};
  const totalPages = Math.max(1, Math.ceil(total / TACTICS_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const rangeStart = total === 0 ? 0 : (safePage - 1) * TACTICS_PAGE_SIZE + 1;
  const rangeEnd = Math.min(safePage * TACTICS_PAGE_SIZE, total);
  const prog = data?.progress ?? { solved: 0, total: 0 };
  const progPct = prog.total > 0 ? Math.round((prog.solved / prog.total) * 100) : 0;
  const recentRun = progress?.kind === "recent";

  const toggleTheme = (t: string) => {
    setThemes((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]));
    setPage(1);
  };

  const openTactic = (id: string) => {
    const idx = items.findIndex((x) => x.id === id);
    writeTacticsNav({
      themes,
      owner,
      status,
      sort,
      band,
      page: safePage,
      index: idx >= 0 ? idx : 0,
      pageItems: items.map((i) => ({ id: i.id })),
      total,
    });
    writeTacticsCache(items);
    router.push(`/chess/puzzles/${encodeURIComponent(id)}`);
  };

  // Keyboard: ↑/↓ (or ←/→) move between cards, Enter opens, PageUp/PageDown change page.
  useEffect(() => {
    setCursor(-1);
  }, [items]);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey || items.length === 0) return;
      const n = items.length;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") setCursor((c) => (c < 0 ? 0 : Math.min(n - 1, c + 1)));
      else if (e.key === "ArrowUp" || e.key === "ArrowLeft") setCursor((c) => (c < 0 ? 0 : Math.max(0, c - 1)));
      else if (e.key === "Enter") {
        const it = items[cursor < 0 ? 0 : cursor];
        if (it) openTactic(it.id);
      } else if (e.key === "PageDown" && safePage < totalPages) setPage(safePage + 1);
      else if (e.key === "PageUp" && safePage > 1) setPage(safePage - 1);
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  useEffect(() => {
    if (cursor >= 0) document.getElementById(`tactic-card-${cursor}`)?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  const ownerOptions: { id: "me" | "opp" | null; label: string }[] = [
    { id: null, label: ct("chessTacticsOwnerAll") },
    { id: "me", label: ct("chessTacticsOwnerMe") },
    { id: "opp", label: ct("chessTacticsOwnerOpp") },
  ];

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden overscroll-y-contain">
      {/* Slim page header — same as the puzzle library. */}
      <div className="flex items-center gap-2 border-b border-zinc-200 px-4 py-2 dark:border-zinc-800">
        <button
          type="button"
          onClick={() => router.push("/chess")}
          aria-label={ct("chessBack")}
          className="text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{ct("chessTacticsTitle")}</h1>
        <span className="font-mono text-[11px] text-zinc-400">({(prog.total || data?.all || 0).toLocaleString()})</span>
        <div className="ml-auto flex items-center gap-2">
          {syncing && recentRun ? (
            <button
              type="button"
              onClick={cancel}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <Square className="h-3 w-3" /> {ct("chessTacticsStop")}
            </button>
          ) : null}
          <button
            type="button"
            onClick={syncRecent}
            disabled={syncing || !user || data?.needsMigration}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            {syncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Swords className="h-3.5 w-3.5" />}
            {ctf("chessTacticsAnalyze", { n: RECENT_GAMES_FOR_TACTICS })}
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        {drawerOpen && (
          <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setDrawerOpen(false)} aria-hidden />
        )}

        {/* SIDEBAR — labels with counts. */}
        <aside
          className={`fixed inset-y-0 left-0 z-40 w-72 overflow-y-auto border-r border-zinc-200 bg-white px-4 py-4 transition-transform dark:border-zinc-800 dark:bg-zinc-900 lg:static lg:inset-auto lg:z-auto lg:flex lg:w-[280px] lg:translate-x-0 lg:flex-col ${
            drawerOpen ? "translate-x-0" : "-translate-x-full pointer-events-none lg:pointer-events-auto lg:translate-x-0"
          }`}
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              {ct("chessFilters")}
            </p>
            <div className="flex items-center gap-2">
              {themes.length > 0 || owner ? (
                <button
                  type="button"
                  onClick={() => {
                    setThemes([]);
                    setOwner(null);
                    setPage(1);
                  }}
                  className="text-[11px] font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                >
                  {ct("chessClearAll")}
                </button>
              ) : null}
              <button type="button" onClick={() => setDrawerOpen(false)} className="text-zinc-400 lg:hidden" aria-label={ct("chessClose")}>
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Level: estimated rating band */}
          <div className="py-2">
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
              {ct("chessTacticsLevel")}
            </p>
            <div className="flex flex-col gap-0.5">
              {(["target", "all"] as const).map((b) => {
                const active = band === b;
                return (
                  <label
                    key={b}
                    className={`flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1.5 text-xs ${
                      active
                        ? "bg-emerald-50 font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                        : "text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    }`}
                  >
                    <input
                      type="radio"
                      name="tactic-band"
                      checked={active}
                      onChange={() => {
                        setBand(b);
                        setPage(1);
                      }}
                      className="h-3.5 w-3.5 shrink-0 border-zinc-300 text-emerald-600 focus:ring-1 focus:ring-emerald-500"
                    />
                    <span>
                      {b === "target"
                        ? ctf("chessTacticsLevelTarget", { min: TACTIC_RATING_BAND.min, max: TACTIC_RATING_BAND.max })
                        : ct("chessTacticsLevelAll")}
                    </span>
                  </label>
                );
              })}
            </div>
            <p className="mt-1 px-1.5 text-[10px] leading-snug text-zinc-400">{ct("chessTacticsLevelHint")}</p>
          </div>

          {/* Whose blow */}
          <div className="border-t border-zinc-100 py-2 dark:border-zinc-800">
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
              {ct("chessTacticsWhose")}
            </p>
            <div className="flex flex-col gap-0.5">
              {ownerOptions.map((o) => {
                const active = owner === o.id;
                return (
                  <label
                    key={o.label}
                    className={`flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1.5 text-xs ${
                      active
                        ? "bg-emerald-50 font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                        : "text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    }`}
                  >
                    <input
                      type="radio"
                      name="tactic-owner"
                      checked={active}
                      onChange={() => {
                        setOwner(o.id);
                        setPage(1);
                      }}
                      className="h-3.5 w-3.5 shrink-0 border-zinc-300 text-emerald-600 focus:ring-1 focus:ring-emerald-500"
                    />
                    <span>{o.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {TACTIC_LABEL_GROUPS.map((g) => {
            const keys = g.keys.filter((k) => (counts[k] ?? 0) > 0 || themes.includes(k));
            if (keys.length === 0) return null;
            return (
              <div key={g.id} className="border-t border-zinc-100 py-2 dark:border-zinc-800">
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                  {ct(GROUP_TITLE[g.id])}
                </p>
                <div className="flex flex-col gap-0.5">
                  {keys.map((k) => {
                    const active = themes.includes(k);
                    return (
                      <label
                        key={k}
                        className={`flex cursor-pointer items-center justify-between gap-2 rounded-md px-1.5 py-1.5 text-xs ${
                          active
                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                            : "text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <input
                            type="checkbox"
                            checked={active}
                            onChange={() => toggleTheme(k)}
                            className="h-3.5 w-3.5 shrink-0 rounded border-zinc-300 text-emerald-600 focus:ring-1 focus:ring-emerald-500"
                          />
                          <span className={active ? "font-semibold" : ""}>{tacticLabel(k, locale)}</span>
                        </span>
                        <span className="shrink-0 font-mono text-[10px] opacity-60">{counts[k] ?? 0}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </aside>

        {/* MAIN */}
        <main className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="sticky top-0 z-10 border-b border-zinc-100 bg-white/95 px-4 py-2 backdrop-blur-sm dark:border-zinc-800 dark:bg-zinc-900/95">
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 lg:hidden dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <Filter className="h-4 w-4" />
                {ct("chessFilters")}
                {themes.length + (owner ? 1 : 0) > 0 ? (
                  <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                    {themes.length + (owner ? 1 : 0)}
                  </span>
                ) : null}
              </button>

              <div className="flex min-w-0 flex-1 items-center gap-1.5">
                <span className="hidden truncate text-[11px] text-zinc-500 dark:text-zinc-400 sm:block">
                  {ctf("chessPuzzlesShowingRange", {
                    start: rangeStart.toLocaleString(),
                    end: rangeEnd.toLocaleString(),
                    total: total.toLocaleString(),
                  })}
                </span>
                <button
                  type="button"
                  disabled={safePage <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span className="hidden sm:inline">{ct("chessPrev")}</span>
                </button>
                <span className="font-mono text-[11px] text-zinc-500">
                  {safePage}/{totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages || loading}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  <span className="hidden sm:inline">{ct("chessNext")}</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <div className="flex shrink-0 items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-700 dark:bg-zinc-800/80">
                {(["all", "unsolved", "solved"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      setStatus(s);
                      setPage(1);
                    }}
                    className={segBtn(status === s)}
                  >
                    {s === "all" ? ct("chessAll") : s === "unsolved" ? ct("chessUnsolved") : ct("chessSolved")}
                  </button>
                ))}
              </div>
              <select
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value as TacticsNav["sort"]);
                  setPage(1);
                }}
                className="shrink-0 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-800 focus:outline-none focus:ring-2 focus:ring-zinc-200 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
              >
                <option value="newest">{ct("chessGamesSortNewest")}</option>
                <option value="random">{ct("chessGamesSortRandom")}</option>
                <option value="hardest">{ct("chessTacticsSortBiggest")}</option>
              </select>
            </div>

            {themes.length > 0 || owner ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {owner ? (
                  <button
                    type="button"
                    onClick={() => {
                      setOwner(null);
                      setPage(1);
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-700 hover:bg-sky-200 dark:bg-sky-950/40 dark:text-sky-300"
                  >
                    {owner === "me" ? ct("chessTacticsOwnerMe") : ct("chessTacticsOwnerOpp")}
                    <X className="h-3 w-3" />
                  </button>
                ) : null}
                {themes.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => toggleTheme(k)}
                    className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300"
                  >
                    {tacticLabel(k, locale)}
                    <X className="h-3 w-3" />
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {/* Sync status */}
          {data?.needsMigration ? (
            <p className="mx-4 mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
              {ct("chessTacticsNeedsMigration")}
            </p>
          ) : syncing ? (
            <div className="mx-4 mt-3 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800/50 dark:text-zinc-300">
              <p className="flex items-center gap-2">
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                {progress
                  ? ctf("chessTacticsAnalyzing", {
                      current: progress.current,
                      total: progress.total,
                      percent: Math.round(progress.percent * 100),
                    })
                  : ct("chessTacticsChecking")}
              </p>
              {progress ? (
                <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700">
                  <div
                    className="h-full rounded-full bg-zinc-500 transition-all"
                    style={{ width: `${((progress.current - 1 + progress.percent) / progress.total) * 100}%` }}
                  />
                </div>
              ) : null}
            </div>
          ) : syncResult?.status === "error" ? (
            <p className="mx-4 mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              {ctf("chessGamesSyncError", { message: syncResult.message })}
            </p>
          ) : syncResult?.status === "done" ? (
            <p className="mx-4 mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
              {syncResult.gamesAnalyzed === 0 && syncResult.remaining === 0 && syncResult.errors.length === 0
                ? ctf("chessTacticsNothingNew", { n: RECENT_GAMES_FOR_TACTICS })
                : ctf("chessTacticsDone", { games: syncResult.gamesAnalyzed, count: syncResult.inserted })}
              {syncResult.remaining > 0 ? ` ${ctf("chessTacticsStopped", { remaining: syncResult.remaining })}` : ""}
            </p>
          ) : null}

          {/* Progress bar — like the library's solved counter. */}
          {prog.total > 0 ? (
            <div className="px-4 pb-1 pt-3">
              <div className="flex items-center justify-between text-xs font-medium text-zinc-600 dark:text-zinc-300">
                <span>
                  {ctf("chessPuzzlesSolvedCount", {
                    solved: prog.solved.toLocaleString(),
                    total: prog.total.toLocaleString(),
                  })}
                </span>
                <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">{progPct}%</span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                <div className="h-full rounded-full bg-emerald-500 transition-all duration-500" style={{ width: `${progPct}%` }} />
              </div>
            </div>
          ) : null}

          {error ? (
            <p className="mx-4 mt-3 rounded-md bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-200">{error}</p>
          ) : null}

          {!loading && items.length === 0 && !data?.needsMigration ? (
            <div className="m-4 flex flex-col items-center gap-3 rounded-xl border border-dashed border-zinc-300 px-4 py-10 text-center dark:border-zinc-700">
              <Swords className="h-6 w-6 text-zinc-400" />
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                {(prog.total || data?.all || 0) === 0
                  ? ctf("chessTacticsEmpty", { n: RECENT_GAMES_FOR_TACTICS })
                  : ct("chessTacticsEmptyFilter")}
              </p>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {items.map((t, i) => (
              <TacticCard key={t.id} index={i} active={i === cursor} tactic={t} onOpen={openTactic} />
            ))}
            {loading &&
              items.length === 0 &&
              Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="flex min-h-[120px] flex-col gap-2 rounded-xl border border-zinc-100 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900/50"
                >
                  <div className="h-6 w-28 animate-pulse rounded bg-zinc-200 dark:bg-zinc-700" />
                  <div className="h-4 w-20 animate-pulse rounded-full bg-zinc-200 dark:bg-zinc-700" />
                  <div className="h-3 w-32 animate-pulse rounded bg-zinc-200 dark:bg-zinc-700" />
                </div>
              ))}
          </div>
        </main>
      </div>
    </div>
  );
}

function TacticCard({
  tactic,
  index,
  active,
  onOpen,
}: {
  tactic: TacticItem;
  index: number;
  active: boolean;
  onOpen: (id: string) => void;
}) {
  const { ct, ctf, locale } = useChessI18n();
  const main = CARD_LABEL_ORDER.filter((k) => tactic.themes.includes(k));
  const headline = main[0]
    ? tacticLabel(main[0], locale)
    : tactic.themes.includes("mate")
      ? tacticLabel("mate", locale)
      : ct("chessTacticsWinMaterial");
  const chips = [...main.slice(1, 3), ...["opening", "middlegame", "endgame"].filter((p) => tactic.themes.includes(p))];
  return (
    <button
      type="button"
      id={`tactic-card-${index}`}
      onClick={() => onOpen(tactic.id)}
      className={`group flex min-h-[120px] flex-col items-stretch gap-2 rounded-xl border bg-white p-3 text-left transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md dark:bg-zinc-900 ${
        active ? "ring-2 ring-emerald-500 ring-offset-1 dark:ring-offset-zinc-900 " : ""
      }${
        tactic.solved ? "border-emerald-200 dark:border-emerald-900/50" : "border-zinc-200 dark:border-zinc-700"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-base font-black leading-tight text-zinc-800 dark:text-zinc-100">{headline}</span>
        {tactic.estRating != null ? (
          <span className="ml-auto shrink-0 font-mono text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
            {ctf("chessTacticsRating", { n: tactic.estRating })}
          </span>
        ) : null}
        {tactic.solved ? (
          <span
            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white shadow-sm ring-2 ring-white dark:ring-zinc-900"
            aria-label={ct("chessTacticsSolvedBadge")}
          >
            <Check className="h-3 w-3 stroke-[3]" />
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-1">
        <span
          className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
            tactic.owner === "me"
              ? "bg-sky-100 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300"
              : "bg-violet-100 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300"
          }`}
        >
          {tactic.owner === "me" ? ct("chessTacticsMine") : ct("chessTacticsOpp")}
        </span>
        <span
          className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
            tactic.found
              ? "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
              : "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
          }`}
        >
          {tactic.found ? ct("chessTacticsFound") : ct("chessTacticsMissed")}
        </span>
      </div>
      {chips.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {chips.map((k) => (
            <span key={k} className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${GROUP_CHIP[groupOf(k) ?? "length"]}`}>
              {tacticLabel(k, locale)}
            </span>
          ))}
        </div>
      ) : null}
      <p className="mt-auto truncate text-[11px] italic text-zinc-500 dark:text-zinc-400">
        {ctf("chessGamesVs", { white: tactic.whiteName ?? "?", black: tactic.blackName ?? "?" })} ·{" "}
        {ctf("chessGamesMove", { n: tactic.fullmove })}
      </p>
    </button>
  );
}

export default function TacticsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 items-center justify-center p-8">
          <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
        </div>
      }
    >
      <TacticsPageInner />
    </Suspense>
  );
}
