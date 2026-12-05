"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDownRight, ArrowLeft, ArrowUpRight, BarChart3, ExternalLink, Loader2, Minus } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { authFetch, useAuth } from "@/lib/auth-context";
import { useChessI18n } from "@/hooks/use-chess-i18n";
import { tacticLabel } from "@/lib/chess/tactics/labels";
import type { StatsGame } from "@/lib/chess/stats/repo";

/**
 * /chess/game-stats — how the user's games are going: errors, blows allowed and
 * missed, accuracy, trends, the patterns they fall for, where they go wrong.
 * Rows come from chess_game_stats (one per analysed game); everything is
 * aggregated here so filters are instant.
 */

type Locale = "en" | "vi";
const TXT = {
  en: {
    title: "Game stats",
    games: "games",
    all: "All",
    lastN: "Last {n}",
    needsMigration: "Run scripts/sql/chess_game_stats.sql in Supabase once to turn on game stats.",
    empty: "No analysed games yet. Press “Update from new games” on the Tactics page; each analysed game is added here.",
    perGame: "per game",
    blunders: "Blunders",
    mistakes: "Mistakes",
    allowed: "Winning blows you allowed",
    allowedSub: "{hit} played by the opponent, {missed} missed",
    missed: "Your winning blows missed",
    missedSub: "you found {found}",
    accuracy: "Accuracy",
    winRate: "Win rate",
    wdl: "{w} W · {d} D · {l} L",
    vsPrev: "vs the {n} games before",
    better: "better",
    worse: "worse",
    trend: "Trend, per 10 games",
    trendNote: "Oldest on the left. Each point is the average of 10 games.",
    trendTooFew: "Needs at least 20 games to show a trend.",
    showTable: "Show as table",
    hideTable: "Hide table",
    block: "Games",
    allowedTitle: "Blows you allow most",
    allowedHint: "Patterns of the opponent's winning blows against you. Click one to practise it.",
    missedTitle: "Your blows you miss most",
    missedHint: "Patterns of winning blows you had but did not play.",
    none: "None in these games.",
    phaseTitle: "Where your mistakes happen",
    phaseHint: "Your mistakes and blunders, by phase of the game.",
    opening: "Opening",
    middlegame: "Middlegame",
    endgame: "Endgame",
    ofErrors: "of your errors",
    splitTitle: "By colour and time control",
    colWhite: "White",
    colBlack: "Black",
    colGames: "Games",
    colWin: "Win %",
    colBlunders: "Blunders / game",
    colAllowed: "Blows allowed / game",
    colAcc: "Accuracy",
    thrownTitle: "Winning, but did not win",
    thrownHint: "Games where you reached at least +3 and then drew or lost.",
    thrownNone: "None in these games.",
    best: "best",
    mate: "mate",
    loss: "Loss",
    draw: "Draw",
    vs: "vs {name}",
  },
  vi: {
    title: "Thống kê ván đấu",
    games: "ván",
    all: "Tất cả",
    lastN: "{n} ván gần nhất",
    needsMigration: "Hãy chạy file scripts/sql/chess_game_stats.sql trong Supabase một lần để bật thống kê.",
    empty: "Chưa có ván nào được phân tích. Bấm “Cập nhật ván mới” ở trang Tactics; mỗi ván phân tích xong sẽ được cộng vào đây.",
    perGame: "mỗi ván",
    blunders: "Blunder",
    mistakes: "Mistake",
    allowed: "Đòn thắng bạn để hở",
    allowedSub: "đối thủ đánh trúng {hit}, bỏ lỡ {missed}",
    missed: "Đòn thắng của bạn bị bỏ lỡ",
    missedSub: "bạn tìm ra {found}",
    accuracy: "Độ chính xác",
    winRate: "Tỉ lệ thắng",
    wdl: "{w} thắng · {d} hoà · {l} thua",
    vsPrev: "so với {n} ván trước đó",
    better: "tốt hơn",
    worse: "kém hơn",
    trend: "Xu hướng, theo từng 10 ván",
    trendNote: "Cũ nhất bên trái. Mỗi điểm là trung bình của 10 ván.",
    trendTooFew: "Cần ít nhất 20 ván để thấy xu hướng.",
    showTable: "Xem dạng bảng",
    hideTable: "Ẩn bảng",
    block: "Ván",
    allowedTitle: "Bạn hay để hở đòn gì",
    allowedHint: "Mẫu các đòn thắng đối thủ có được trước bạn. Bấm vào một mẫu để luyện.",
    missedTitle: "Đòn bạn hay bỏ lỡ",
    missedHint: "Mẫu các đòn thắng bạn có nhưng không đi.",
    none: "Không có trong các ván này.",
    phaseTitle: "Bạn hay sai ở giai đoạn nào",
    phaseHint: "Các nước Mistake và Blunder của bạn, theo giai đoạn ván cờ.",
    opening: "Khai cuộc",
    middlegame: "Trung cuộc",
    endgame: "Tàn cuộc",
    ofErrors: "số lỗi",
    splitTitle: "Theo màu quân và loại ván",
    colWhite: "Trắng",
    colBlack: "Đen",
    colGames: "Số ván",
    colWin: "Thắng %",
    colBlunders: "Blunder / ván",
    colAllowed: "Đòn để hở / ván",
    colAcc: "Độ chính xác",
    thrownTitle: "Đang thắng mà không thắng",
    thrownHint: "Các ván bạn từng hơn ít nhất +3 nhưng cuối cùng hoà hoặc thua.",
    thrownNone: "Không có trong các ván này.",
    best: "cao nhất",
    mate: "chiếu hết",
    loss: "Thua",
    draw: "Hoà",
    vs: "gặp {name}",
  },
} as const;
type Key = keyof (typeof TXT)["en"];

const RANGES = [20, 50, 100, 0] as const; // 0 = all
const TIME_CLASSES = ["all", "rapid", "blitz"] as const;
const BLOCK = 10;

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

interface Summary {
  n: number;
  blunders: number;
  mistakes: number;
  allowed: number;
  allowedHit: number;
  allowedMissed: number;
  missed: number;
  found: number;
  accuracy: number | null;
  winRate: number;
  w: number;
  d: number;
  l: number;
}

function summarize(gs: StatsGame[]): Summary {
  const acc = gs.map((g) => g.accuracy).filter((a): a is number => a != null);
  const w = gs.filter((g) => g.result === "win").length;
  const d = gs.filter((g) => g.result === "draw").length;
  return {
    n: gs.length,
    blunders: avg(gs.map((g) => g.blunders)),
    mistakes: avg(gs.map((g) => g.mistakes)),
    allowed: avg(gs.map((g) => g.allowedHit + g.allowedMissed)),
    allowedHit: gs.reduce((a, g) => a + g.allowedHit, 0),
    allowedMissed: gs.reduce((a, g) => a + g.allowedMissed, 0),
    missed: avg(gs.map((g) => g.myMissed)),
    found: gs.reduce((a, g) => a + g.myFound, 0),
    accuracy: acc.length ? avg(acc) : null,
    winRate: gs.length ? (w / gs.length) * 100 : 0,
    w,
    d,
    l: gs.length - w - d,
  };
}

function sumMotifs(gs: StatsGame[], pick: (g: StatsGame) => Record<string, number>) {
  const out: Record<string, number> = {};
  for (const g of gs) for (const [k, v] of Object.entries(pick(g))) out[k] = (out[k] ?? 0) + v;
  return Object.entries(out).sort((a, b) => b[1] - a[1]);
}

const fmt = (v: number, digits = 2) => v.toFixed(digits).replace(/\.?0+$/, "") || "0";

export default function ChessStatsPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { locale } = useChessI18n();
  const L: Locale = locale === "vi" ? "vi" : "en";
  const t = (k: Key, vars?: Record<string, string | number>) => {
    let s: string = TXT[L][k];
    for (const [a, b] of Object.entries(vars ?? {})) s = s.replaceAll(`{${a}}`, String(b));
    return s;
  };

  const [games, setGames] = useState<StatsGame[] | null>(null);
  const [needsMigration, setNeedsMigration] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [range, setRange] = useState<(typeof RANGES)[number]>(50);
  const [timeClass, setTimeClass] = useState<(typeof TIME_CLASSES)[number]>("all");
  const [showTable, setShowTable] = useState(false);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    authFetch("/api/chess/stats")
      .then(async (r) => {
        const d = (await r.json()) as { games?: StatsGame[]; needsMigration?: boolean; error?: string };
        if (!alive) return;
        if (!r.ok || d.error) setError(d.error ?? `HTTP ${r.status}`);
        setNeedsMigration(Boolean(d.needsMigration));
        setGames(d.games ?? []);
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [user]);

  // Newest first, filtered by time control.
  const byClass = useMemo(
    () => (games ?? []).filter((g) => timeClass === "all" || g.timeClass === timeClass),
    [games, timeClass],
  );
  const current = useMemo(() => (range ? byClass.slice(0, range) : byClass), [byClass, range]);
  const previous = useMemo(() => (range ? byClass.slice(range, range * 2) : []), [byClass, range]);
  const cur = useMemo(() => summarize(current), [current]);
  const prev = useMemo(() => (previous.length >= Math.max(5, (range || 0) / 2) ? summarize(previous) : null), [previous, range]);

  // Trend: blocks of 10 over every game of this time control, oldest first.
  const blocks = useMemo(() => {
    const chrono = [...byClass].reverse();
    const out: { label: string; date: string; blunders: number; allowed: number; accuracy: number | null }[] = [];
    for (let i = 0; i + BLOCK <= chrono.length; i += BLOCK) {
      const s = summarize(chrono.slice(i, i + BLOCK));
      const last = chrono[i + BLOCK - 1]?.playedAt;
      out.push({
        label: `${i + 1}–${i + BLOCK}`,
        date: last ? new Date(last).toLocaleDateString(L === "vi" ? "vi-VN" : "en-GB", { day: "numeric", month: "short" }) : "",
        blunders: Number(s.blunders.toFixed(2)),
        allowed: Number(s.allowed.toFixed(2)),
        accuracy: s.accuracy == null ? null : Number(s.accuracy.toFixed(1)),
      });
    }
    return out;
  }, [byClass, L]);

  const allowedMotifs = useMemo(() => sumMotifs(current, (g) => g.allowedMotifs), [current]);
  const missedMotifs = useMemo(() => sumMotifs(current, (g) => g.missedMotifs), [current]);
  const phases = useMemo(() => {
    const p = { opening: 0, middlegame: 0, endgame: 0 };
    for (const g of current) {
      p.opening += g.errorPhases.opening;
      p.middlegame += g.errorPhases.middlegame;
      p.endgame += g.errorPhases.endgame;
    }
    return p;
  }, [current]);
  const thrown = useMemo(() => current.filter((g) => g.wasWinning), [current]);

  const splitRows = useMemo(() => {
    const rows: { label: string; gs: StatsGame[] }[] = [
      { label: t("colWhite"), gs: current.filter((g) => g.side === "w") },
      { label: t("colBlack"), gs: current.filter((g) => g.side === "b") },
    ];
    if (timeClass === "all") {
      for (const tc of ["rapid", "blitz", "bullet", "daily"]) {
        const gs = current.filter((g) => g.timeClass === tc);
        if (gs.length) rows.push({ label: tc[0]!.toUpperCase() + tc.slice(1), gs });
      }
    }
    return rows.filter((r) => r.gs.length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, timeClass, L]);

  const seg = (on: boolean) =>
    `rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
      on
        ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-100"
        : "text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200"
    }`;

  const loading = games === null && !error;
  const empty = games !== null && byClass.length === 0;

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden overscroll-y-contain">
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 px-4 py-2 dark:border-zinc-800">
        <button
          type="button"
          onClick={() => router.push("/chess")}
          aria-label="Back"
          className="text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{t("title")}</h1>
        <span className="font-mono text-[11px] text-zinc-400">
          ({(games?.length ?? 0).toLocaleString()} {t("games")})
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-xl border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-700 dark:bg-zinc-800/80">
            {TIME_CLASSES.map((tc) => (
              <button key={tc} type="button" onClick={() => setTimeClass(tc)} className={seg(timeClass === tc)}>
                {tc === "all" ? t("all") : tc[0]!.toUpperCase() + tc.slice(1)}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-0.5 rounded-xl border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-700 dark:bg-zinc-800/80">
            {RANGES.map((r) => (
              <button key={r} type="button" onClick={() => setRange(r)} className={seg(range === r)}>
                {r === 0 ? t("all") : t("lastN", { n: r })}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-6xl space-y-5 p-4">
        {error ? (
          <p className="rounded-md bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-200">{error}</p>
        ) : null}
        {needsMigration ? (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
            {t("needsMigration")}
          </p>
        ) : null}
        {loading ? (
          <div className="flex justify-center p-10">
            <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
          </div>
        ) : null}
        {empty && !needsMigration ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-zinc-300 px-4 py-10 text-center dark:border-zinc-700">
            <BarChart3 className="h-6 w-6 text-zinc-400" />
            <p className="text-sm text-zinc-500 dark:text-zinc-400">{t("empty")}</p>
          </div>
        ) : null}

        {!loading && !empty ? (
          <>
            {/* ── Headline numbers ─────────────────────────────────── */}
            <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              <Kpi label={t("blunders")} sub={t("perGame")} value={fmt(cur.blunders)} delta={prev ? cur.blunders - prev.blunders : null} lowerIsBetter t={t} prevN={previous.length} />
              <Kpi label={t("mistakes")} sub={t("perGame")} value={fmt(cur.mistakes)} delta={prev ? cur.mistakes - prev.mistakes : null} lowerIsBetter t={t} prevN={previous.length} />
              <Kpi
                label={t("allowed")}
                sub={`${t("perGame")} · ${t("allowedSub", { hit: cur.allowedHit, missed: cur.allowedMissed })}`}
                value={fmt(cur.allowed)}
                delta={prev ? cur.allowed - prev.allowed : null}
                lowerIsBetter
                t={t}
                prevN={previous.length}
              />
              <Kpi
                label={t("missed")}
                sub={`${t("perGame")} · ${t("missedSub", { found: cur.found })}`}
                value={fmt(cur.missed)}
                delta={prev ? cur.missed - prev.missed : null}
                lowerIsBetter
                t={t}
                prevN={previous.length}
              />
              <Kpi
                label={t("accuracy")}
                value={cur.accuracy == null ? "–" : `${cur.accuracy.toFixed(1)}%`}
                delta={prev && cur.accuracy != null && prev.accuracy != null ? cur.accuracy - prev.accuracy : null}
                unit="%"
                t={t}
                prevN={previous.length}
              />
              <Kpi
                label={t("winRate")}
                sub={t("wdl", { w: cur.w, d: cur.d, l: cur.l })}
                value={`${Math.round(cur.winRate)}%`}
                delta={prev ? cur.winRate - prev.winRate : null}
                unit="%"
                t={t}
                prevN={previous.length}
              />
            </section>

            {/* ── Trend ────────────────────────────────────────────── */}
            <section className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{t("trend")}</h2>
                {blocks.length >= 2 ? (
                  <button
                    type="button"
                    onClick={() => setShowTable((s) => !s)}
                    className="text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                  >
                    {showTable ? t("hideTable") : t("showTable")}
                  </button>
                ) : null}
              </div>
              {blocks.length < 2 ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">{t("trendTooFew")}</p>
              ) : (
                <>
                  <p className="mb-3 text-xs text-zinc-500 dark:text-zinc-400">{t("trendNote")}</p>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <TrendChart title={`${t("blunders")} / ${t("games")}`} data={blocks} dataKey="blunders" />
                    <TrendChart title={`${t("allowed")} / ${t("games")}`} data={blocks} dataKey="allowed" />
                    <TrendChart title={`${t("accuracy")} (%)`} data={blocks} dataKey="accuracy" />
                  </div>
                  {showTable ? (
                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="text-zinc-500 dark:text-zinc-400">
                          <tr>
                            <th className="py-1 pr-3 font-medium">{t("block")}</th>
                            <th className="py-1 pr-3 font-medium" />
                            <th className="py-1 pr-3 text-right font-medium">{t("blunders")}</th>
                            <th className="py-1 pr-3 text-right font-medium">{t("allowed")}</th>
                            <th className="py-1 text-right font-medium">{t("accuracy")}</th>
                          </tr>
                        </thead>
                        <tbody className="font-mono text-zinc-800 dark:text-zinc-200">
                          {blocks.map((b) => (
                            <tr key={b.label} className="border-t border-zinc-100 dark:border-zinc-800">
                              <td className="py-1 pr-3">{b.label}</td>
                              <td className="py-1 pr-3 font-sans text-zinc-500">{b.date}</td>
                              <td className="py-1 pr-3 text-right">{b.blunders}</td>
                              <td className="py-1 pr-3 text-right">{b.allowed}</td>
                              <td className="py-1 text-right">{b.accuracy ?? "–"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : null}
                </>
              )}
            </section>

            {/* ── Patterns ─────────────────────────────────────────── */}
            <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <MotifCard title={t("allowedTitle")} hint={t("allowedHint")} rows={allowedMotifs} owner="opp" locale={L} none={t("none")} />
              <MotifCard title={t("missedTitle")} hint={t("missedHint")} rows={missedMotifs} owner="me" locale={L} none={t("none")} />
            </section>

            {/* ── Phases + split ───────────────────────────────────── */}
            <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{t("phaseTitle")}</h2>
                <p className="mb-3 text-xs text-zinc-500 dark:text-zinc-400">{t("phaseHint")}</p>
                {(() => {
                  const total = phases.opening + phases.middlegame + phases.endgame;
                  return (["opening", "middlegame", "endgame"] as const).map((p) => {
                    const share = total ? (phases[p] / total) * 100 : 0;
                    return (
                      <Bar
                        key={p}
                        label={t(p)}
                        share={share}
                        right={`${phases[p]} · ${Math.round(share)}% ${t("ofErrors")}`}
                      />
                    );
                  });
                })()}
              </div>

              <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900">
                <h2 className="mb-3 text-sm font-semibold text-zinc-900 dark:text-zinc-100">{t("splitTitle")}</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-zinc-500 dark:text-zinc-400">
                      <tr>
                        <th className="py-1 pr-3 font-medium" />
                        <th className="py-1 pr-3 text-right font-medium">{t("colGames")}</th>
                        <th className="py-1 pr-3 text-right font-medium">{t("colWin")}</th>
                        <th className="py-1 pr-3 text-right font-medium">{t("colBlunders")}</th>
                        <th className="py-1 pr-3 text-right font-medium">{t("colAllowed")}</th>
                        <th className="py-1 text-right font-medium">{t("colAcc")}</th>
                      </tr>
                    </thead>
                    <tbody className="text-zinc-800 dark:text-zinc-200">
                      {splitRows.map((r) => {
                        const s = summarize(r.gs);
                        return (
                          <tr key={r.label} className="border-t border-zinc-100 dark:border-zinc-800">
                            <td className="py-1.5 pr-3 font-medium">{r.label}</td>
                            <td className="py-1.5 pr-3 text-right font-mono">{s.n}</td>
                            <td className="py-1.5 pr-3 text-right font-mono">{Math.round(s.winRate)}%</td>
                            <td className="py-1.5 pr-3 text-right font-mono">{fmt(s.blunders)}</td>
                            <td className="py-1.5 pr-3 text-right font-mono">{fmt(s.allowed)}</td>
                            <td className="py-1.5 text-right font-mono">{s.accuracy == null ? "–" : `${s.accuracy.toFixed(1)}%`}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>

            {/* ── Thrown wins ──────────────────────────────────────── */}
            <section className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {t("thrownTitle")} <span className="font-mono text-xs font-normal text-zinc-400">({thrown.length})</span>
              </h2>
              <p className="mb-3 text-xs text-zinc-500 dark:text-zinc-400">{t("thrownHint")}</p>
              {thrown.length === 0 ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">{t("thrownNone")}</p>
              ) : (
                <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {thrown.map((g) => (
                    <li key={g.gameId} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-xs">
                      <span className="w-20 shrink-0 text-zinc-500">
                        {g.playedAt ? new Date(g.playedAt).toLocaleDateString(L === "vi" ? "vi-VN" : "en-GB") : "–"}
                      </span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                          g.result === "loss"
                            ? "bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-300"
                            : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                        }`}
                      >
                        {g.result === "loss" ? t("loss") : t("draw")}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-zinc-800 dark:text-zinc-200">
                        {t("vs", { name: g.opponent ?? "?" })}
                        {g.oppRating ? <span className="text-zinc-400"> ({g.oppRating})</span> : null} ·{" "}
                        <span className="text-zinc-500">
                          {g.side === "w" ? t("colWhite") : t("colBlack")} · {t("best")}{" "}
                          <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                            {g.maxEvalCp >= 9000 ? t("mate") : `+${(g.maxEvalCp / 100).toFixed(1)}`}
                          </span>
                        </span>
                      </span>
                      {g.sourceUrl ? (
                        <a
                          href={g.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex shrink-0 items-center gap-1 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                        >
                          Chess.com <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        ) : null}
      </div>
    </div>
  );
}

function Kpi({
  label,
  sub,
  value,
  delta,
  lowerIsBetter = false,
  unit = "",
  prevN,
  t,
}: {
  label: string;
  sub?: string;
  value: string;
  delta: number | null;
  lowerIsBetter?: boolean;
  unit?: string;
  prevN: number;
  t: (k: Key, vars?: Record<string, string | number>) => string;
}) {
  const flat = delta == null || Math.abs(delta) < (unit ? 0.5 : 0.05);
  const good = !flat && (lowerIsBetter ? delta! < 0 : delta! > 0);
  const Icon = flat ? Minus : delta! > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <div className="flex flex-col rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-700 dark:bg-zinc-900">
      <p className="text-xs font-medium text-zinc-600 dark:text-zinc-300">{label}</p>
      <p className="mt-1 font-mono text-2xl font-bold text-zinc-900 dark:text-zinc-50">{value}</p>
      {sub ? <p className="text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">{sub}</p> : null}
      {delta != null ? (
        <p
          className={`mt-auto flex items-center gap-0.5 pt-1.5 text-[11px] font-medium ${
            flat ? "text-zinc-500" : good ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"
          }`}
          title={t("vsPrev", { n: prevN })}
        >
          <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {flat ? "±0" : `${delta! > 0 ? "+" : "−"}${fmt(Math.abs(delta!), unit ? 1 : 2)}${unit}`}{" "}
          {!flat ? <span>({good ? t("better") : t("worse")})</span> : null}
          <span className="ml-1 truncate font-normal text-zinc-400">{t("vsPrev", { n: prevN })}</span>
        </p>
      ) : null}
    </div>
  );
}

function TrendChart({
  title,
  data,
  dataKey,
}: {
  title: string;
  data: { label: string; date: string }[];
  dataKey: "blunders" | "allowed" | "accuracy";
}) {
  return (
    <figure className="min-w-0">
      <figcaption className="mb-1 text-xs font-medium text-zinc-600 dark:text-zinc-300">{title}</figcaption>
      {/* Single series: blue-600 on light, blue-500 on dark (validated). */}
      <div className="h-40 text-blue-600 dark:text-blue-500">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
            <CartesianGrid stroke="currentColor" strokeOpacity={0.08} vertical={false} />
            <XAxis dataKey="date" tick={{ fontSize: 10, fill: "#71717a" }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
            <YAxis
              tick={{ fontSize: 10, fill: "#71717a" }}
              tickLine={false}
              axisLine={false}
              domain={dataKey === "accuracy" ? ["dataMin - 3", "dataMax + 3"] : [0, "auto"]}
              allowDecimals
              tickFormatter={(v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1))}
            />
            <Tooltip
              cursor={{ stroke: "#a1a1aa", strokeWidth: 1 }}
              contentStyle={{ fontSize: 11, borderRadius: 8, borderColor: "#e4e4e7" }}
              labelFormatter={(_, p) => {
                const row = p?.[0]?.payload as { label: string; date: string } | undefined;
                return row ? `#${row.label} · ${row.date}` : "";
              }}
              formatter={(v: number) => [v, title]}
            />
            <Line
              type="monotone"
              dataKey={dataKey}
              stroke="currentColor"
              strokeWidth={2}
              dot={{ r: 3, strokeWidth: 0, fill: "currentColor" }}
              activeDot={{ r: 5, strokeWidth: 2, stroke: "#fff" }}
              connectNulls
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

function Bar({ label, share, right, href }: { label: string; share: number; right: string; href?: string }) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-zinc-800 dark:text-zinc-200">{label}</span>
        <span className="shrink-0 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">{right}</span>
      </div>
      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
        <div className="h-full rounded-full bg-blue-600 dark:bg-blue-500" style={{ width: `${Math.max(share, 1)}%` }} />
      </div>
    </>
  );
  return href ? (
    <Link href={href} className="block rounded-md px-1.5 py-1.5 transition hover:bg-zinc-50 dark:hover:bg-zinc-800/60">
      {body}
    </Link>
  ) : (
    <div className="px-1.5 py-1.5">{body}</div>
  );
}

function MotifCard({
  title,
  hint,
  rows,
  owner,
  locale,
  none,
}: {
  title: string;
  hint: string;
  rows: [string, number][];
  owner: "me" | "opp";
  locale: Locale;
  none: string;
}) {
  const total = rows.reduce((a, [, v]) => a + v, 0);
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900">
      <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{title}</h2>
      <p className="mb-3 text-xs text-zinc-500 dark:text-zinc-400">{hint}</p>
      {rows.length === 0 ? (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">{none}</p>
      ) : (
        rows.slice(0, 8).map(([k, v]) => {
          const share = total ? (v / total) * 100 : 0;
          return (
            <Bar
              key={k}
              label={tacticLabel(k, locale)}
              share={share}
              right={`${v} · ${Math.round(share)}%`}
              href={`/chess/tactics?owner=${owner}&themes=${encodeURIComponent(k)}&status=all`}
            />
          );
        })
      )}
    </div>
  );
}
