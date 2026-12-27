"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { BookDown, Check, Loader2, Newspaper, RefreshCw, Search } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { KindleBasketCheckbox, useNewsKindleBasket } from "@/components/news-kindle-basket-provider";
import { KINDLE_EPUB_MAX_ARTICLES } from "@/lib/guardian-kindle-epub";
import type { VnexpressListItemEn } from "@/app/api/vnexpress/list/route";
import type { VnexpressSection } from "@/lib/vnexpress/source";
import { vnexpressClient } from "@/lib/vnexpress/client";

/** "vietnam": every feed except World (the default view). */
type Tab = VnexpressSection | "vietnam" | "hanoi";

const SECTIONS: { id: Tab; en: string; vi: string }[] = [
  { id: "vietnam", en: "Vietnam", vi: "Việt Nam" },
  { id: "hanoi", en: "Hanoi", vi: "Hà Nội" },
  { id: "thoi-su", en: "News", vi: "Thời sự" },
  { id: "kinh-doanh", en: "Business", vi: "Kinh doanh" },
  { id: "khoa-hoc-cong-nghe", en: "Tech & Science", vi: "Công nghệ" },
  { id: "bat-dong-san", en: "Property", vi: "Bất động sản" },
  { id: "oto-xe-may", en: "Cars", vi: "Xe" },
  { id: "phap-luat", en: "Law", vi: "Pháp luật" },
  { id: "doi-song", en: "Life", vi: "Đời sống" },
  { id: "suc-khoe", en: "Health", vi: "Sức khoẻ" },
  { id: "giao-duc", en: "Education", vi: "Giáo dục" },
  { id: "du-lich", en: "Travel", vi: "Du lịch" },
  { id: "giai-tri", en: "Entertainment", vi: "Giải trí" },
  { id: "goc-nhin", en: "Opinion", vi: "Góc nhìn" },
  { id: "the-gioi", en: "World", vi: "Thế giới" },
];

function ago(iso: string | null, vi: boolean): string {
  if (!iso) return "";
  const mins = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (mins < 60) return vi ? `${mins} phút trước` : `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return vi ? `${h} giờ trước` : `${h}h ago`;
  const d = Math.round(h / 24);
  return vi ? `${d} ngày trước` : `${d}d ago`;
}

export function VnexpressDailyNewsPanel() {
  const { t, locale } = useI18n();
  const vi = locale === "vi";
  const [items, setItems] = useState<VnexpressListItemEn[] | null>(null);
  const [section, setSection] = useState<Tab>("vietnam");
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const kindle = useNewsKindleBasket();
  const [readUrls, setReadUrls] = useState<Set<string>>(new Set());
  const [reload, setReload] = useState(0);
  const lateTries = useRef(0);
  /** A list request is running (the cached list may be on screen meanwhile). */
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    setReadUrls(vnexpressClient.readReadUrls());
    // Show the last list at once; the fetch below refreshes it.
    const cached = vnexpressClient.readCachedList<VnexpressListItemEn[]>();
    if (cached?.length) setItems((cur) => cur ?? cached);
  }, []);

  useEffect(() => {
    let alive = true;
    let waiting = false;
    let again: ReturnType<typeof setTimeout> | undefined;
    setError(null);
    setRefreshing(true);
    fetch("/api/vnexpress/list", { cache: "no-store" })
      .then(async (r) => {
        // A timeout returns an HTML page, not JSON: say so plainly.
        const d = (await r.json().catch(() => ({
          error: `The news server took too long (HTTP ${r.status}). Press refresh to try again.`,
        }))) as { items?: VnexpressListItemEn[]; error?: string; refreshing?: boolean };
        if (!alive) return;
        if (!r.ok || d.error) setError(d.error ?? `HTTP ${r.status}`);
        else {
          setItems(d.items ?? []);
          vnexpressClient.writeCachedList(d.items ?? []);
          // An older list came at once; the new one is being made on the server.
          if (d.refreshing && lateTries.current++ < 4) {
            waiting = true;
            again = setTimeout(() => setReload((n) => n + 1), 6_000);
          } else lateTries.current = 0;
        }
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => alive && setRefreshing(waiting));
    return () => {
      alive = false;
      clearTimeout(again);
    };
  }, [reload]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (items ?? []).filter(
      (i) =>
        (section === "vietnam"
          ? i.section !== "the-gioi"
          : section === "hanoi"
            ? i.hanoi
            : i.section === section) &&
        (!q || i.titleEn.toLowerCase().includes(q) || i.titleVi.toLowerCase().includes(q)),
    );
  }, [items, query, section]);

  const showKindleChrome = (items?.length ?? 0) > 0 || kindle.basketCount > 0;
  const kindleBtn =
    "inline-flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold shadow-sm transition disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto sm:whitespace-nowrap";

  return (
    <div className="min-h-screen w-full bg-[#F6F7F9] pb-12 font-sans text-[#111827] dark:bg-zinc-950 dark:text-zinc-100">
      <header className="mx-auto mb-3 max-w-6xl overflow-hidden rounded-2xl border border-zinc-200/90 bg-white shadow-md shadow-zinc-200/40 ring-1 ring-black/[0.03] dark:border-zinc-800 dark:bg-zinc-900/90 dark:shadow-none dark:ring-white/[0.04]">
        <div className="flex flex-col gap-4 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="border-l-4 border-l-red-700 pl-3 dark:border-l-red-500">
            <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl dark:text-zinc-50">
              {t("dailyNewsSourceVnexpress")}
            </h1>
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-stretch sm:gap-3">
          <div className="flex w-full items-stretch gap-2 sm:w-auto sm:min-w-[22rem]">
            <label className="flex flex-1 items-center gap-2 rounded-xl border border-zinc-200/90 bg-zinc-50/90 px-3 py-2.5 dark:border-zinc-600 dark:bg-zinc-950/50">
              <Search className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
              <input
                type="search"
                placeholder={t("dailyNewsSearchPlaceholder")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="min-w-0 flex-1 bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-100"
              />
            </label>
            <button
              type="button"
              onClick={() => setReload((n) => n + 1)}
              disabled={refreshing}
              aria-label={vi ? "Tải lại" : "Reload"}
              title={refreshing ? (vi ? "Đang tải bài mới…" : "Loading new stories…") : undefined}
              className="shrink-0 rounded-xl border border-zinc-200 px-3 text-zinc-500 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              <RefreshCw className={`h-4 w-4${refreshing ? " animate-spin" : ""}`} />
            </button>
          </div>
          {showKindleChrome ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2">
              <button
                type="button"
                onClick={kindle.toggleSelectMode}
                disabled={kindle.exportBusy}
                className={`${kindleBtn} border-zinc-200/90 bg-white text-zinc-800 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800/80`}
              >
                {kindle.selectMode ? t("dailyNewsKindleDoneSelecting") : t("dailyNewsKindleSelectArticles")}
              </button>
              {kindle.selectMode || kindle.basketCount > 0 ? (
                <button
                  type="button"
                  onClick={(e) => void kindle.exportBasket(e)}
                  disabled={kindle.exportBusy || kindle.basketCount === 0}
                  title={
                    [
                      kindle.atMax
                        ? t("dailyNewsKindleMaxArticlesNote").replace("{n}", String(KINDLE_EPUB_MAX_ARTICLES))
                        : "",
                      t("dailyNewsKindleExportFilenameHint"),
                    ]
                      .filter(Boolean)
                      .join(" · ") || undefined
                  }
                  className={`${kindleBtn} border-emerald-200/90 bg-white text-emerald-900 hover:bg-emerald-50 dark:border-emerald-800/80 dark:bg-zinc-900 dark:text-emerald-100 dark:hover:bg-emerald-950/40`}
                >
                  {kindle.exportBusy ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
                  ) : (
                    <BookDown className="h-4 w-4 shrink-0" aria-hidden />
                  )}
                  {kindle.exportBusy
                    ? t("dailyNewsSportKindleBuilding")
                    : kindle.basketCount > 0
                      ? `${t("dailyNewsKindleExportSelected")} (${kindle.basketCount})`
                      : t("dailyNewsKindleExportSelected")}
                </button>
              ) : null}
              {kindle.basketCount > 0 ? (
                <button
                  type="button"
                  onClick={kindle.clearBasket}
                  disabled={kindle.exportBusy}
                  className={`${kindleBtn} border-zinc-200/90 bg-white font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800/80`}
                >
                  {t("dailyNewsKindleClearBasket")}
                </button>
              ) : null}
            </div>
          ) : null}
          </div>
        </div>
        {kindle.exportError ? (
          <p className="border-t border-emerald-100/80 px-4 py-2 text-center text-sm text-red-600 dark:border-emerald-900/40 dark:text-red-400 sm:px-6">
            {kindle.exportError}
          </p>
        ) : null}
      </header>

      <div className="mx-auto max-w-6xl px-0.5">
        <div className="mb-4 flex flex-wrap gap-2">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSection(s.id)}
              aria-pressed={section === s.id}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${
                section === s.id
                  ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                  : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              }`}
            >
              {vi ? s.vi : s.en}
            </button>
          ))}
        </div>
        {error ? (
          <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-200">{error}</p>
        ) : null}
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {items === null && !error
            ? Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="animate-pulse overflow-hidden rounded-2xl border border-zinc-200/90 bg-white dark:border-zinc-700 dark:bg-zinc-900"
                >
                  <div className="aspect-[16/10] bg-zinc-200 dark:bg-zinc-800" />
                  <div className="space-y-2 p-4">
                    <div className="h-5 w-[85%] rounded bg-zinc-200 dark:bg-zinc-800" />
                    <div className="h-3 w-24 rounded bg-zinc-100 dark:bg-zinc-800/80" />
                  </div>
                </div>
              ))
            : shown.map((i) => {
                const read = readUrls.has(i.url);
                const selected = kindle.isVnexpressSelected(i.url);
                return (
                  <div key={i.url} className="relative min-w-0">
                  {kindle.selectMode ? (
                    <KindleBasketCheckbox
                      kindleSelect={{
                        checked: selected,
                        onToggle: () => kindle.toggleVnexpress({ url: i.url, title: i.titleEn }),
                        checkboxDisabled: kindle.atMax || kindle.exportBusy,
                        ariaLabel: i.titleEn,
                      }}
                    />
                  ) : null}
                  <Link
                    href={`/news/vnexpress/read?url=${encodeURIComponent(i.url)}`}
                    prefetch={false}
                    className="group flex flex-col overflow-hidden rounded-2xl bg-white shadow-[0_10px_40px_-12px_rgba(15,23,42,0.14)] ring-1 ring-zinc-900/[0.04] transition duration-300 hover:-translate-y-1 hover:shadow-[0_22px_50px_-12px_rgba(15,23,42,0.22)] dark:bg-zinc-900 dark:ring-white/[0.06]"
                  >
                    <div className="relative aspect-[16/10] w-full overflow-hidden bg-zinc-100 dark:bg-zinc-800">
                      {i.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={i.image}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center">
                          <Newspaper className="h-10 w-10 text-zinc-400" />
                        </div>
                      )}
                      {read && !kindle.selectMode ? (
                        <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white shadow">
                          <Check className="h-3 w-3" /> {vi ? "Đã đọc" : "Read"}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex flex-1 flex-col p-3.5 sm:p-4">
                      <h3 className="line-clamp-3 text-lg font-extrabold leading-[1.35] tracking-tight text-zinc-900 dark:text-zinc-50">
                        {i.titleEn}
                      </h3>
                      <p className="mt-auto pt-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-400 dark:text-zinc-500">
                        {[SECTIONS.find((x) => x.id === i.section)?.[vi ? "vi" : "en"], ago(i.publishedAt, vi)]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                  </Link>
                  </div>
                );
              })}
        </div>
        {items && shown.length === 0 ? (
          <p className="py-10 text-center text-sm text-zinc-500">{vi ? "Không có bài nào." : "No stories."}</p>
        ) : null}
      </div>
    </div>
  );
}
