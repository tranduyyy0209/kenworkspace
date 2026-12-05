"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Chess } from "chess.js";
import {
  BarChart3,
  BookOpen,
  Calendar,
  ChevronRight,
  Microscope,
  Play,
  Swords,
  Trophy,
} from "lucide-react";
import { useChessI18n } from "@/hooks/use-chess-i18n";
import type { ChessTranslationKey } from "@/lib/chess/chess-i18n";
import {
  CHESS_LAST_ACTIVITY_KEY,
  readPuzzleLibraryNav,
  type ChessHomeActivity,
} from "./chess-workspace-shared";

// ─── Home ─────────────────────────────────────────────────────────────────────

/** Tailwind-safe accent maps (dynamic `bg-${color}-100` classes are purged and never applied). */
const HOME_ICON_SHELL: Record<
  "amber" | "orange" | "emerald" | "rose" | "teal" | "sky",
  { shell: string; icon: string }
> = {
  amber: {
    shell: "bg-amber-100 dark:bg-amber-950/45",
    icon: "text-amber-700 dark:text-amber-400",
  },
  orange: {
    shell: "bg-orange-100 dark:bg-orange-950/45",
    icon: "text-orange-700 dark:text-orange-400",
  },
  emerald: {
    shell: "bg-emerald-100 dark:bg-emerald-950/45",
    icon: "text-emerald-700 dark:text-emerald-400",
  },
  rose: {
    shell: "bg-rose-100 dark:bg-rose-950/45",
    icon: "text-rose-700 dark:text-rose-400",
  },
  teal: {
    shell: "bg-teal-100 dark:bg-teal-950/45",
    icon: "text-teal-700 dark:text-teal-400",
  },
  sky: {
    shell: "bg-zinc-100 dark:bg-zinc-950/45",
    icon: "text-zinc-700 dark:text-zinc-400",
  },
};

function HomeSectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-400 dark:text-zinc-500">
      {children}
    </p>
  );
}

// ─── Mini board (SVG, FEN-driven) ────────────────────────────────────────────

const MINI_BOARD_GLYPHS: Record<string, string> = {
  K: "♔", Q: "♕", R: "♖", B: "♗", N: "♘", P: "♙",
  k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟",
};

function MiniBoard({ fen, size = 120 }: { fen: string; size?: number }) {
  const positionPart = fen.split(" ")[0] ?? "";
  const ranks = positionPart.split("/");
  const cell = size / 8;
  const elements: React.ReactNode[] = [];

  for (let r = 0; r < 8; r++) {
    let f = 0;
    const rankStr = ranks[r] ?? "";
    for (const c of rankStr) {
      if (/\d/.test(c)) {
        const skip = parseInt(c, 10);
        for (let i = 0; i < skip; i++) {
          const dark = (r + f) % 2 === 1;
          elements.push(
            <rect
              key={`b-${r}-${f}`}
              x={f * cell}
              y={r * cell}
              width={cell}
              height={cell}
              fill={dark ? "#b58863" : "#f0d9b5"}
            />,
          );
          f++;
        }
      } else {
        const dark = (r + f) % 2 === 1;
        elements.push(
          <rect
            key={`b-${r}-${f}`}
            x={f * cell}
            y={r * cell}
            width={cell}
            height={cell}
            fill={dark ? "#b58863" : "#f0d9b5"}
          />,
        );
        elements.push(
          <text
            key={`p-${r}-${f}`}
            x={f * cell + cell / 2}
            y={r * cell + cell * 0.78}
            fontSize={cell * 0.92}
            textAnchor="middle"
            fill={c === c.toUpperCase() ? "#fafafa" : "#1a1a1a"}
            stroke={c === c.toUpperCase() ? "#1a1a1a" : "transparent"}
            strokeWidth={0.6}
            style={{
              fontFamily:
                '"Segoe UI Symbol", "Apple Color Emoji", "Noto Color Emoji", system-ui, sans-serif',
            }}
          >
            {MINI_BOARD_GLYPHS[c] ?? ""}
          </text>,
        );
        f++;
      }
    }
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="rounded-md ring-1 ring-zinc-300/60 dark:ring-zinc-700/60"
      role="img"
      aria-hidden
    >
      {elements}
    </svg>
  );
}

// ─── Lichess daily puzzle ────────────────────────────────────────────────────
//
// https://lichess.org/api/puzzle/daily — public, CORS-enabled, refreshes
// once per UTC day. We cache the response in localStorage keyed by YYYY-MM-DD
// so navigating back to /chess does not refetch.

interface LichessDailyPuzzle {
  puzzle: {
    id: string;
    rating: number;
    plays: number;
    initialPly: number;
    solution: string[];
    themes: string[];
  };
  game: {
    id: string;
    pgn: string;
    perf: { key: string; name: string };
    rated: boolean;
    players: { name: string; color: string; rating?: number }[];
    clock?: string;
  };
}

const LICHESS_DAILY_CACHE_KEY = "lichess-daily-puzzle-v1";

function todayDateStamp(): string {
  const d = new Date();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${d.getUTCFullYear()}-${m}-${day}`;
}

function readDailyPuzzleCache(): LichessDailyPuzzle | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LICHESS_DAILY_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { date: string; payload: LichessDailyPuzzle };
    if (parsed.date !== todayDateStamp()) return null;
    return parsed.payload;
  } catch {
    return null;
  }
}

function writeDailyPuzzleCache(payload: LichessDailyPuzzle): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      LICHESS_DAILY_CACHE_KEY,
      JSON.stringify({ date: todayDateStamp(), payload }),
    );
  } catch {
    // ignore quota errors
  }
}

/** Replay the PGN up to `initialPly` and return the resulting FEN. */
function fenAtPly(pgn: string, initialPly: number): string {
  const board = new Chess();
  try {
    board.loadPgn(pgn, { strict: false });
  } catch {
    return new Chess().fen();
  }
  const history = board.history({ verbose: true });
  const replay = new Chess();
  for (let i = 0; i < Math.min(initialPly, history.length); i++) {
    const m = history[i];
    replay.move({ from: m.from, to: m.to, promotion: m.promotion });
  }
  return replay.fen();
}

const HOME_LAST_ACTIVITY_KEYS: Record<ChessHomeActivity, ChessTranslationKey> = {
  "play-lobby": "chessHomeResumePlayLobby",
  puzzles: "chessHomeResumePuzzleLibrary",
  "opening-trainer": "chessHomeResumeOpeningTrainer",
  "endgame-trainer": "chessHomeResumeEndgameTrainer",
};

export function HomeView({
  onPlay,
  onPuzzles,
  onOpenings,
  onEndgames,
}: {
  onPlay: () => void;
  onPuzzles: () => void;
  onOpenings: () => void;
  onEndgames: () => void;
}) {
  const router = useRouter();
  const { ct, relativeTime } = useChessI18n();
  const [resumePuzzleId, setResumePuzzleId] = useState<string | null>(null);
  const [lastActivity, setLastActivity] = useState<{ mode: ChessHomeActivity; at: number } | null>(
    null,
  );

  useEffect(() => {
    const nav = readPuzzleLibraryNav();
    const id = nav?.pageItems[nav.index]?.id;
    setResumePuzzleId(id ?? null);
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(CHESS_LAST_ACTIVITY_KEY);
      if (!raw) return;
      const p = JSON.parse(raw) as { mode?: string; at?: number };
      if (
        p.at == null ||
        typeof p.at !== "number" ||
        !p.mode ||
        !(p.mode in HOME_LAST_ACTIVITY_KEYS)
      ) {
        return;
      }
      setLastActivity({ mode: p.mode as ChessHomeActivity, at: p.at });
    } catch {
      setLastActivity(null);
    }
  }, []);

  function resumeLastSession() {
    if (!lastActivity) return;
    switch (lastActivity.mode) {
      case "play-lobby":
        onPlay();
        break;
      case "puzzles":
        onPuzzles();
        break;
      case "opening-trainer":
        onOpenings();
        break;
      case "endgame-trainer":
        onEndgames();
        break;
    }
  }

  /** Avoid duplicating “puzzles” when we already show Continue puzzle. */
  const showResumeSession = Boolean(
    lastActivity && !(resumePuzzleId && lastActivity.mode === "puzzles"),
  );

  // Hero pickup — only render if there's something concrete to resume.
  const hero =
    resumePuzzleId
      ? {
          title: ct("chessHomeResumePuzzleTitle"),
          subtitle: ct("chessHomeResumePuzzleSubtitle"),
          ctaLabel: ct("chessContinue"),
          onClick: () =>
            router.push(`/chess/puzzles/${encodeURIComponent(resumePuzzleId)}`),
          when: null as string | null,
        }
      : showResumeSession && lastActivity
        ? {
            title: ct(HOME_LAST_ACTIVITY_KEYS[lastActivity.mode]),
            subtitle: ct("chessHomeResumeSessionSubtitle"),
            ctaLabel: ct("chessContinue"),
            onClick: resumeLastSession,
            when: relativeTime(lastActivity.at),
          }
        : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="mx-auto w-full px-4 pb-10 pt-4 sm:px-8" style={{ maxWidth: 1200 }}>
        <div className="flex flex-col gap-7">
          {/* ─── Hero ────────────────────────────────────────────────── */}
          {hero ? (
            <section>
              <button
                type="button"
                onClick={hero.onClick}
                className="group flex w-full items-center gap-4 rounded-2xl border border-zinc-200 border-l-2 border-l-emerald-500 bg-gradient-to-r from-emerald-50/80 via-white to-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md dark:border-zinc-800 dark:border-l-emerald-500 dark:from-emerald-950/25 dark:via-zinc-900 dark:to-zinc-900 sm:p-5"
              >
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-md shadow-emerald-500/30 sm:h-16 sm:w-16">
                  <Play className="h-6 w-6 sm:h-7 sm:w-7" fill="currentColor" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-700 dark:text-emerald-300">
                    {hero.subtitle}
                  </p>
                  <h2 className="mt-1 truncate text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-xl">
                    {hero.title}
                  </h2>
                  {hero.when ? (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">{hero.when}</p>
                  ) : null}
                </div>
                <span className="hidden shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition group-hover:bg-emerald-700 sm:inline-flex">
                  {hero.ctaLabel}
                  <ChevronRight className="h-4 w-4 transition group-hover:translate-x-0.5" aria-hidden />
                </span>
                <ChevronRight className="h-5 w-5 shrink-0 text-emerald-500 transition group-hover:translate-x-0.5 sm:hidden" aria-hidden />
              </button>
            </section>
          ) : null}

          {/* ─── Main (Puzzles + Analysis, no dead space) ─────────────── */}
          <section>
            <HomeSectionLabel>{ct("chessHomeMain")}</HomeSectionLabel>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <MainTile
                title={ct("chessHomePuzzlesTitle")}
                subtitle={ct("chessHomePuzzlesSubtitle")}
                cta={ct("chessHomePuzzlesCta")}
                accent="amber"
                icon={BookOpen}
                onClick={onPuzzles}
              />
              <MainTile
                title={ct("chessHomeAnalysisTitle")}
                subtitle={ct("chessHomeAnalysisSubtitle")}
                cta={ct("chessHomeAnalysisCta")}
                accent="teal"
                icon={Microscope}
                href="/chess/analysis"
              />
              <MainTile
                title={ct("chessHomeFromGamesTitle")}
                subtitle={ct("chessHomeFromGamesSubtitle")}
                cta={ct("chessHomeFromGamesCta")}
                accent="emerald"
                icon={Trophy}
                href="/chess/games"
              />
              <MainTile
                title={ct("chessTacticsTitle")}
                subtitle={ct("chessTacticsSubtitle")}
                cta={ct("chessTacticsCta")}
                accent="orange"
                icon={Swords}
                href="/chess/tactics"
              />
              <MainTile
                title={ct("chessStatsTitle")}
                subtitle={ct("chessStatsSubtitle")}
                cta={ct("chessStatsCta")}
                accent="sky"
                icon={BarChart3}
                href="/chess/game-stats"
                wide
              />
            </div>
          </section>

          {/* ─── Daily puzzle (Lichess) ──────────────────────────────── */}
          <DailyPuzzleSection />
        </div>
      </div>
    </div>
  );
}

// ─── Main tile (used in the 3-up Main row) ───────────────────────────────────

const MAIN_TILE_ACCENTS: Record<
  "amber" | "orange" | "teal" | "emerald" | "sky",
  { borderL: string; gradient: string; ctaText: string; pill: string }
> = {
  amber: {
    borderL: "border-l-amber-500 dark:border-l-amber-500",
    gradient:
      "from-amber-50/80 via-white to-white dark:from-amber-950/25 dark:via-zinc-900 dark:to-zinc-900",
    ctaText: "text-amber-800 dark:text-amber-300",
    pill: "bg-amber-100 text-amber-700 dark:bg-amber-950/45 dark:text-amber-400",
  },
  orange: {
    borderL: "border-l-orange-500 dark:border-l-orange-500",
    gradient:
      "from-orange-50/80 via-white to-white dark:from-orange-950/25 dark:via-zinc-900 dark:to-zinc-900",
    ctaText: "text-orange-800 dark:text-orange-300",
    pill: "bg-orange-100 text-orange-700 dark:bg-orange-950/45 dark:text-orange-400",
  },
  teal: {
    borderL: "border-l-teal-500 dark:border-l-teal-500",
    gradient:
      "from-teal-50/80 via-white to-white dark:from-teal-950/25 dark:via-zinc-900 dark:to-zinc-900",
    ctaText: "text-teal-800 dark:text-teal-300",
    pill: "bg-teal-100 text-teal-700 dark:bg-teal-950/45 dark:text-teal-400",
  },
  sky: {
    borderL: "border-l-sky-500 dark:border-l-sky-500",
    gradient:
      "from-sky-50/80 via-white to-white dark:from-sky-950/25 dark:via-zinc-900 dark:to-zinc-900",
    ctaText: "text-sky-800 dark:text-sky-300",
    pill: "bg-sky-100 text-sky-700 dark:bg-sky-950/45 dark:text-sky-400",
  },
  emerald: {
    borderL: "border-l-emerald-500 dark:border-l-emerald-500",
    gradient:
      "from-emerald-50/80 via-white to-white dark:from-emerald-950/25 dark:via-zinc-900 dark:to-zinc-900",
    ctaText: "text-emerald-800 dark:text-emerald-300",
    pill: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/45 dark:text-emerald-400",
  },
};

function MainTile({
  title,
  subtitle,
  cta,
  accent,
  icon: Icon,
  onClick,
  href,
  wide = false,
}: {
  title: string;
  subtitle: string;
  cta: string;
  accent: "amber" | "orange" | "teal" | "emerald" | "sky";
  icon: React.ElementType;
  onClick?: () => void;
  href?: string;
  /** Span both columns of the 2-column grid. */
  wide?: boolean;
}) {
  const a = MAIN_TILE_ACCENTS[accent];
  const className = `group flex h-full flex-col rounded-2xl border border-zinc-200 border-l-2 ${a.borderL} bg-gradient-to-br ${a.gradient} p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-zinc-300 hover:shadow-md dark:border-zinc-700 ${wide ? "md:col-span-2" : ""}`;

  const inner = (
    <>
      <div className="flex w-full items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            {title}
          </p>
          <p className="mt-1 text-sm leading-snug text-zinc-600 dark:text-zinc-400">
            {subtitle}
          </p>
        </div>
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${a.pill}`}>
          <Icon className="h-5 w-5" aria-hidden />
        </div>
      </div>
      <span className={`mt-3 inline-flex items-center gap-1 text-sm font-semibold ${a.ctaText}`}>
        {cta}
        <ChevronRight className="h-4 w-4 transition group-hover:translate-x-0.5" aria-hidden />
      </span>
    </>
  );

  return href ? (
    <Link href={href} className={className}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={className}>
      {inner}
    </button>
  );
}

// ─── Daily puzzle (Lichess) ──────────────────────────────────────────────────

interface DailyPuzzleViewModel {
  id: string;
  fen: string;
  rating: number;
  themes: string[];
  initialPly: number;
}

function DailyPuzzleSection() {
  const { ct } = useChessI18n();
  const [data, setData] = useState<DailyPuzzleViewModel | null | "error">(
    () => {
      const cached = readDailyPuzzleCache();
      return cached ? buildDailyPuzzleViewModel(cached) : null;
    },
  );

  useEffect(() => {
    if (data) return; // cache already supplied

    let cancelled = false;
    fetch("https://lichess.org/api/puzzle/daily", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(`lichess daily ${res.status}`);
        return (await res.json()) as LichessDailyPuzzle;
      })
      .then((payload) => {
        if (cancelled) return;
        writeDailyPuzzleCache(payload);
        setData(buildDailyPuzzleViewModel(payload));
      })
      .catch(() => {
        if (!cancelled) setData("error");
      });

    return () => {
      cancelled = true;
    };
  }, [data]);

  if (data === "error") return null; // hide entirely on fetch failure

  return (
    <section>
      <HomeSectionLabel>{ct("chessHomeDailyPuzzle")}</HomeSectionLabel>
      {data === null ? (
        <DailyPuzzleSkeleton />
      ) : (
        <Link
          href={dailyPuzzleHref(data)}
          className="group flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-zinc-300 hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-600 sm:flex-row sm:items-center sm:p-5"
        >
          <div className="shrink-0 self-center sm:self-start">
            <MiniBoard fen={data.fen} size={160} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 text-zinc-400" aria-hidden />
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
                {ct("chessHomeDailyToday")}
              </p>
            </div>
            <h3 className="mt-1 text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
              {ct("chessHomeDailyTitle")}
            </h3>
            <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
              {ct("chessHomeDailyRating")}{" "}
              <span className="font-mono tabular-nums">{data.rating}</span>
            </p>
            {data.themes.length ? (
              <div className="mt-2 flex flex-wrap gap-1">
                {data.themes.slice(0, 5).map((t) => (
                  <span
                    key={t}
                    className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                  >
                    {t}
                  </span>
                ))}
              </div>
            ) : null}
            <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
              {ct("chessSolve")}
              <ChevronRight className="h-4 w-4 transition group-hover:translate-x-0.5" aria-hidden />
            </span>
          </div>
        </Link>
      )}
    </section>
  );
}

function DailyPuzzleSkeleton() {
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 sm:flex-row sm:items-center sm:p-5">
      <div className="h-40 w-40 shrink-0 animate-pulse rounded-md bg-zinc-100 dark:bg-zinc-800" />
      <div className="flex-1 space-y-2">
        <div className="h-3 w-24 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800" />
        <div className="h-5 w-48 animate-pulse rounded bg-zinc-200 dark:bg-zinc-700" />
        <div className="h-3 w-32 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800" />
        <div className="flex gap-1 pt-1">
          <div className="h-4 w-12 animate-pulse rounded-full bg-zinc-100 dark:bg-zinc-800" />
          <div className="h-4 w-16 animate-pulse rounded-full bg-zinc-100 dark:bg-zinc-800" />
          <div className="h-4 w-14 animate-pulse rounded-full bg-zinc-100 dark:bg-zinc-800" />
        </div>
      </div>
    </div>
  );
}

function buildDailyPuzzleViewModel(p: LichessDailyPuzzle): DailyPuzzleViewModel {
  return {
    id: p.puzzle.id,
    fen: fenAtPly(p.game.pgn, p.puzzle.initialPly),
    rating: p.puzzle.rating,
    themes: p.puzzle.themes ?? [],
    initialPly: p.puzzle.initialPly,
  };
}

/** Daily puzzle deep-link — open the actual Lichess puzzle by id. The puzzle
 *  viewer falls back to the Lichess API when the id isn't in our local mirror. */
function dailyPuzzleHref(d: DailyPuzzleViewModel): string {
  return `/chess/puzzles/${encodeURIComponent(d.id)}`;
}
