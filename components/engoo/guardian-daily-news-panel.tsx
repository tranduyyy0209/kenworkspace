"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BookDown, LayoutGrid, Loader2, Search } from "lucide-react";
import type { GuardianListItem } from "@/lib/guardian-content-types";
import type { TranslationKey } from "@/lib/i18n";
import {
  GUARDIAN_HUB_SECTIONS,
  guardianHubListReturnTo,
  guardianHubNavigateParams,
  parseGuardianHubSectionParam,
  type GuardianHubInitialBySection,
  type GuardianListSection,
} from "@/lib/guardian-list-fetch";
import { useI18n } from "@/components/i18n-provider";
import { Pagination } from "@/components/pagination";
import { KINDLE_EPUB_MAX_ARTICLES } from "@/lib/guardian-kindle-epub";
import { useNewsKindleBasket } from "@/components/news-kindle-basket-provider";
import { GuardianSportCard } from "@/components/engoo/engoo-daily-news-home";

const SECTION_LABEL_KEYS: Record<GuardianListSection, TranslationKey> = {
  world: "dailyNewsGuardianNewsTab",
  sport: "dailyNewsGuardianSportTab",
  business: "dailyNewsGuardianBusinessTab",
  technology: "dailyNewsGuardianTechnologyTab",
  lifeandstyle: "dailyNewsGuardianLifeStyleTab",
  culture: "dailyNewsGuardianCultureTab",
  travel: "dailyNewsGuardianTravelTab",
};

function emptyItemsRecord(): Record<GuardianListSection, GuardianListItem[]> {
  return {
    world: [],
    sport: [],
    business: [],
    technology: [],
    lifeandstyle: [],
    culture: [],
    travel: [],
  };
}

function GuardianStoryGrid({
  items,
  returnTo,
  kindleSelectForItem,
}: {
  items: GuardianListItem[];
  returnTo: string;
  kindleSelectForItem?: (item: GuardianListItem) =>
    | {
        checked: boolean;
        onToggle: () => void;
        checkboxDisabled: boolean;
        ariaLabel: string;
      }
    | undefined;
}) {
  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((item) => {
        const ks = kindleSelectForItem?.(item);
        return (
          <div key={item.id} className="min-w-0">
            <GuardianSportCard
              item={item}
              returnTo={returnTo}
              kindleSelect={ks}
            />
          </div>
        );
      })}
    </div>
  );
}

function GuardianListSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }).map((_, i) => (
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
      ))}
    </div>
  );
}

export function GuardianDailyNewsPanel({
  initialBySection,
}: {
  /** SSR prefetch per tab — skips the first client fetch for populated sections. */
  initialBySection?: GuardianHubInitialBySection | null;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Serialize query so tab tracking updates when `gsection`/`gtab` change even if
  // `useSearchParams()`'s object identity is stable on some hosts (Netlify CDN).
  const hubQueryKey = searchParams.toString();
  const urlSection = useMemo(
    () =>
      parseGuardianHubSectionParam(new URLSearchParams(hubQueryKey)),
    [hubQueryKey],
  );

  /**
   * Some deploy hosts lag updating `useSearchParams()` after `router.replace`, so the
   * grid keeps showing the previous section until a full reload. Optimistic section
   * follows the tab click immediately; we drop it once URL matches or on popstate.
   */
  const [optimisticSection, setOptimisticSection] =
    useState<GuardianListSection | null>(null);
  const activeSection = optimisticSection ?? urlSection;

  useEffect(() => {
    if (
      optimisticSection !== null &&
      optimisticSection === urlSection
    ) {
      setOptimisticSection(null);
    }
  }, [optimisticSection, urlSection]);

  useEffect(() => {
    const onPopState = () => {
      setOptimisticSection(null);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const {
    selectMode: kindleSelectMode,
    toggleSelectMode: toggleKindleSelectMode,
    basketCount: kindleSelectionCount,
    atMax: kindleAtMax,
    toggleGuardian,
    isGuardianSelected,
    exportBasket,
    exportBusy: kindleBusy,
    exportError: kindleError,
    clearExportError,
    clearBasket,
  } = useNewsKindleBasket();

  const hasInitial = useCallback(
    (s: GuardianListSection) =>
      Boolean(initialBySection?.[s] && initialBySection[s]!.length > 0),
    [initialBySection],
  );

  const [itemsBySection, setItemsBySection] = useState<
    Record<GuardianListSection, GuardianListItem[]>
  >(() => {
    const base = emptyItemsRecord();
    if (initialBySection) {
      for (const s of GUARDIAN_HUB_SECTIONS) {
        const arr = initialBySection[s];
        if (arr?.length) base[s] = arr;
      }
    }
    return base;
  });

  const [loadingBySection, setLoadingBySection] = useState<
    Record<GuardianListSection, boolean>
  >(() => {
    const section = parseGuardianHubSectionParam(
      new URLSearchParams(hubQueryKey),
    );
    return Object.fromEntries(
      GUARDIAN_HUB_SECTIONS.map((s) => [
        s,
        s === section && !hasInitial(s),
      ]),
    ) as Record<GuardianListSection, boolean>;
  });

  const [errorBySection, setErrorBySection] = useState<
    Record<GuardianListSection, string | null>
  >(
    Object.fromEntries(GUARDIAN_HUB_SECTIONS.map((s) => [s, null])) as Record<
      GuardianListSection,
      string | null
    >,
  );

  const [noKey, setNoKey] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const GUARDIAN_PAGE_SIZE = 30;

  const loadList = useCallback(
    async (section: GuardianListSection, opts?: { silent?: boolean }) => {
      const silent = opts?.silent ?? false;
      if (!silent) {
        setLoadingBySection((prev) => ({ ...prev, [section]: true }));
      }
      setErrorBySection((prev) => ({ ...prev, [section]: null }));
      setNoKey(false);
      try {
        const res = await fetch(
          `/api/guardian/list?section=${section}&pageSize=50`,
          {
            credentials: "same-origin",
            cache: "no-store",
          },
        );
        const text = await res.text();
        let json: {
          items?: GuardianListItem[];
          section?: GuardianListSection;
          error?: string;
          code?: string;
        };
        try {
          json = JSON.parse(text) as typeof json;
        } catch {
          if (process.env.NODE_ENV === "development") {
            console.warn("[guardian/list:client] non-JSON body", {
              status: res.status,
              preview: text.replace(/\s+/g, " ").trim().slice(0, 200),
            });
          }
          if (!silent) {
            setErrorBySection((prev) => ({
              ...prev,
              [section]: t("guardianListUnexpectedResponse").replace(
                "{status}",
                String(res.status),
              ),
            }));
            setItemsBySection((prev) => ({ ...prev, [section]: [] }));
          }
          return;
        }
        if (res.status === 503) {
          if (!silent) {
            setNoKey(true);
            setItemsBySection((prev) => ({ ...prev, [section]: [] }));
          }
          return;
        }
        if (!res.ok) {
          const msg = json.error ?? t("dailyNewsGuardianLoadError");
          const code = json.code?.trim();
          if (!silent) {
            setErrorBySection((prev) => ({
              ...prev,
              [section]: code ? `${msg} (code: ${code})` : msg,
            }));
            setItemsBySection((prev) => ({ ...prev, [section]: [] }));
          }
          return;
        }
        if (json.section && json.section !== section) {
          if (process.env.NODE_ENV === "development") {
            console.warn("[guardian/list:client] section mismatch", {
              requested: section,
              got: json.section,
            });
          }
          if (!silent) {
            setErrorBySection((prev) => ({
              ...prev,
              [section]: t("dailyNewsGuardianLoadError"),
            }));
            setItemsBySection((prev) => ({ ...prev, [section]: [] }));
          }
          return;
        }
        setItemsBySection((prev) => ({
          ...prev,
          [section]: json.items ?? [],
        }));
      } catch {
        if (!silent) {
          setErrorBySection((prev) => ({
            ...prev,
            [section]: t("dailyNewsGuardianLoadError"),
          }));
          setItemsBySection((prev) => ({ ...prev, [section]: [] }));
        }
      } finally {
        setLoadingBySection((prev) => ({ ...prev, [section]: false }));
      }
    },
    [t],
  );

  const itemsBySectionRef = useRef(itemsBySection);
  itemsBySectionRef.current = itemsBySection;
  const prevActiveSectionRef = useRef(activeSection);

  useEffect(() => {
    prevActiveSectionRef.current = activeSection;

    const items = itemsBySectionRef.current[activeSection];
    if (items.length > 0) {
      setLoadingBySection((prev) => ({ ...prev, [activeSection]: false }));
      void loadList(activeSection, { silent: true });
      return;
    }
    void loadList(activeSection);
  }, [activeSection, loadList]);

  const setGuardianSection = useCallback(
    (section: GuardianListSection) => {
      setOptimisticSection(section);
      const p = guardianHubNavigateParams(
        section,
        new URLSearchParams(hubQueryKey),
      );
      const q = p.toString();
      router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
    },
    [pathname, router, hubQueryKey],
  );

  const filteredItems = useMemo(() => {
    const raw = itemsBySection[activeSection];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return raw;
    return raw.filter((x) => x.webTitle.toLowerCase().includes(q));
  }, [itemsBySection, activeSection, searchQuery]);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeSection, searchQuery]);

  const loading = loadingBySection[activeSection];
  const error = errorBySection[activeSection];
  const totalPages = Math.max(
    1,
    Math.ceil(filteredItems.length / GUARDIAN_PAGE_SIZE),
  );
  const safePage = Math.min(currentPage, totalPages);
  const filtered = filteredItems.slice(
    (safePage - 1) * GUARDIAN_PAGE_SIZE,
    safePage * GUARDIAN_PAGE_SIZE,
  );
  const emptyMessage =
    activeSection === "sport"
      ? t("dailyNewsSportEmpty")
      : t("dailyNewsGuardianEmpty");

  const listReturnTo = useMemo(
    () =>
      guardianHubListReturnTo(
        activeSection,
        new URLSearchParams(hubQueryKey),
      ),
    [activeSection, hubQueryKey],
  );

  const guardianKindleSelectForItem = useCallback(
    (item: GuardianListItem) => {
      const selected = isGuardianSelected(item.id);
      if (!kindleSelectMode && !selected) return undefined;
      return {
        checked: selected,
        onToggle: () => {
          toggleGuardian(item);
        },
        checkboxDisabled: kindleSelectMode && kindleAtMax && !selected,
        ariaLabel: t("dailyNewsKindleSelectArticleAria"),
      };
    },
    [
      kindleSelectMode,
      isGuardianSelected,
      toggleGuardian,
      kindleAtMax,
      t,
    ],
  );

  useEffect(() => {
    clearExportError();
  }, [activeSection, clearExportError]);

  const showKindleChrome =
    !loading &&
    !noKey &&
    (filteredItems.length > 0 || kindleSelectionCount > 0);

  return (
    <div className="min-h-screen w-full bg-[#F6F7F9] pb-12 font-sans text-[#111827] dark:bg-zinc-950 dark:text-zinc-100">
      <header className="mx-auto mb-3 max-w-6xl overflow-hidden rounded-2xl border border-zinc-200/90 bg-white shadow-md shadow-zinc-200/40 ring-1 ring-black/[0.03] dark:border-zinc-800 dark:bg-zinc-900/90 dark:shadow-none dark:ring-white/[0.04]">
        <div className="flex flex-col gap-4 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:pb-5">
          <div className="border-l-4 border-l-rose-600 pl-3 dark:border-l-rose-500">
            <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl dark:text-zinc-50">
              {t("dailyNewsSourceGuardian")}
            </h1>
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:min-w-[22rem] sm:flex-row sm:items-stretch sm:gap-3">
            <label className="flex w-full flex-1 items-center gap-2 rounded-xl border border-zinc-200/90 bg-zinc-50/90 px-3 py-2.5 shadow-inner shadow-zinc-200/20 dark:border-zinc-600 dark:bg-zinc-950/50 dark:shadow-none">
              <Search
                className="h-4 w-4 shrink-0 text-zinc-400 dark:text-zinc-500"
                aria-hidden
              />
              <input
                type="search"
                placeholder={t("dailyNewsSearchPlaceholder")}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="min-w-0 flex-1 bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-400 focus-visible:ring-0 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
            </label>
            {showKindleChrome ? (
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:min-w-0 sm:shrink-0">
                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2">
                  <button
                    type="button"
                    onClick={toggleKindleSelectMode}
                    disabled={kindleBusy}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-200/90 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-800 shadow-sm transition hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800/80 sm:w-auto sm:whitespace-nowrap"
                  >
                    {kindleSelectMode
                      ? t("dailyNewsKindleDoneSelecting")
                      : t("dailyNewsKindleSelectArticles")}
                  </button>
                  {kindleSelectMode || kindleSelectionCount > 0 ? (
                    <button
                      type="button"
                      onClick={(e) => void exportBasket(e)}
                      disabled={
                        kindleBusy || kindleSelectionCount === 0
                      }
                      title={
                        [
                          kindleAtMax
                            ? t("dailyNewsKindleMaxArticlesNote").replace(
                                "{n}",
                                String(KINDLE_EPUB_MAX_ARTICLES),
                              )
                            : "",
                          t("dailyNewsKindleExportFilenameHint"),
                        ]
                          .filter(Boolean)
                          .join(" · ") || undefined
                      }
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-rose-200/90 bg-white px-4 py-2.5 text-sm font-semibold text-rose-900 shadow-sm transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-rose-800/80 dark:bg-zinc-900 dark:text-rose-100 dark:hover:bg-rose-950/40 sm:w-auto sm:whitespace-nowrap"
                    >
                      {kindleBusy ? (
                        <Loader2
                          className="h-4 w-4 shrink-0 animate-spin"
                          aria-hidden
                        />
                      ) : (
                        <BookDown className="h-4 w-4 shrink-0" aria-hidden />
                      )}
                      {kindleBusy
                        ? t("dailyNewsSportKindleBuilding")
                        : kindleSelectionCount > 0
                          ? `${t("dailyNewsKindleExportSelected")} (${kindleSelectionCount})`
                          : t("dailyNewsKindleExportSelected")}
                    </button>
                  ) : null}
                  {kindleSelectionCount > 0 ? (
                    <button
                      type="button"
                      onClick={clearBasket}
                      disabled={kindleBusy}
                      className="inline-flex w-full items-center justify-center rounded-xl border border-zinc-200/90 bg-white px-4 py-2.5 text-sm font-medium text-zinc-600 shadow-sm transition hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800/80 sm:w-auto sm:whitespace-nowrap"
                    >
                      {t("dailyNewsKindleClearBasket")}
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        </div>
        {kindleError ? (
          <p className="border-t border-rose-100/80 px-4 py-2 text-center text-sm text-red-600 dark:border-rose-900/40 dark:text-red-400 sm:px-6">
            {kindleError}
          </p>
        ) : null}
        <nav
          className="flex gap-0.5 overflow-x-auto border-t border-zinc-100/90 bg-zinc-50/40 px-2 pb-1.5 pt-2 [-ms-overflow-style:none] [scrollbar-width:none] dark:border-zinc-800 dark:bg-zinc-950/30 sm:gap-1 sm:px-4 [&::-webkit-scrollbar]:hidden"
          aria-label={t("dailyNewsGuardianSubNavAria")}
        >
          {GUARDIAN_HUB_SECTIONS.map((section) => {
            const active = activeSection === section;
            const showGrid = section === "world";
            return (
              <button
                key={section}
                type="button"
                onClick={() => setGuardianSection(section)}
                className={`group relative flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2.5 text-left text-sm transition-colors duration-200 sm:px-4 ${
                  active
                    ? "engoo-news-tab-active font-bold text-rose-800 dark:text-rose-200"
                    : "font-medium text-zinc-500 hover:bg-white/80 hover:text-rose-700 dark:text-zinc-400 dark:hover:bg-zinc-800/90 dark:hover:text-rose-300/90"
                }`}
              >
                {showGrid ? (
                  <LayoutGrid
                    className={`h-3.5 w-3.5 shrink-0 transition-colors ${active ? "text-rose-600 dark:text-rose-400" : "opacity-55 group-hover:opacity-80"}`}
                    aria-hidden
                  />
                ) : null}
                {t(SECTION_LABEL_KEYS[section])}
              </button>
            );
          })}
        </nav>
      </header>

      <div
        className="mx-auto mb-2 h-px max-w-6xl bg-gradient-to-r from-transparent via-zinc-200 to-transparent dark:via-zinc-700"
        aria-hidden
      />

      <main className="mx-auto mt-8 max-w-6xl px-1 sm:mt-10 sm:px-0">
        {noKey ? (
          <p className="mb-6 rounded-xl border border-amber-200/90 bg-amber-50/90 px-4 py-4 text-sm text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100">
            {t("dailyNewsGuardianNoKey")}
          </p>
        ) : null}
        {error ? (
          <p className="mb-4 text-center text-sm text-red-600 dark:text-red-400">
            {error}
          </p>
        ) : null}
        {loading ? (
          <GuardianListSkeleton />
        ) : !noKey && filteredItems.length === 0 ? (
          <p className="py-20 text-center text-zinc-500 dark:text-zinc-400">
            {emptyMessage}
          </p>
        ) : (
          <>
            <GuardianStoryGrid
              items={filtered}
              returnTo={listReturnTo}
              kindleSelectForItem={
                kindleSelectMode || kindleSelectionCount > 0
                  ? guardianKindleSelectForItem
                  : undefined
              }
            />
            <Pagination
              currentPage={safePage}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
            />
          </>
        )}
      </main>
    </div>
  );
}
