"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { appLocalDateYmd, getAppTimeZone } from "@/lib/app-timezone";
import type { GuardianListItem } from "@/lib/guardian-content-types";
import type { Locale } from "@/lib/i18n";
import { useI18n } from "@/components/i18n-provider";
import { Check } from "lucide-react";
import {
  buildKindleEpubBlob,
  kindleDefaultEpubStem,
  KINDLE_EPUB_MAX_ARTICLES,
  sanitizeKindleEpubStem,
  triggerEpubDownload,
} from "@/lib/guardian-kindle-epub";
import { appendKindleExportRecord, KINDLE_EXPORT_HISTORY_UPDATED_EVENT } from "@/lib/kindle-export-history";
import {
  basketEntryKey,
  fetchArticlesForBasketEntriesDetailed,
  type NewsKindleBasketEntry,
} from "@/lib/news-kindle-basket";
import { authFetch, getAuthToken } from "@/lib/auth-context";
import {
  clearNewsKindleBasketSnapshot,
  loadNewsKindleBasketSnapshot,
  saveNewsKindleBasketSnapshot,
} from "@/lib/news-kindle-basket-storage";

function kindleDailyNewsBookTitle(locale: Locale): string {
  const ymd = appLocalDateYmd();
  const [y, m, d] = ymd.split("-").map(Number);
  const date = new Date(y!, m! - 1, d!);
  if (locale === "vi") {
    return new Intl.DateTimeFormat("vi-VN", {
      day: "numeric",
      month: "numeric",
      year: "numeric",
      timeZone: getAppTimeZone(),
    }).format(date);
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: getAppTimeZone(),
  }).format(date);
}

export function KindleBasketCheckbox({
  kindleSelect,
}: {
  kindleSelect: {
    checked: boolean;
    onToggle: () => void;
    checkboxDisabled: boolean;
    ariaLabel: string;
  };
}) {
  const blocked = kindleSelect.checkboxDisabled && !kindleSelect.checked;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={kindleSelect.checked}
      aria-disabled={blocked}
      disabled={blocked}
      aria-label={kindleSelect.ariaLabel}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!blocked) kindleSelect.onToggle();
      }}
      className={`pointer-events-auto absolute right-3 top-3 z-[40] flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-zinc-200/90 bg-white/95 shadow-md backdrop-blur-sm transition dark:border-zinc-600 dark:bg-zinc-900/95 ${blocked ? "cursor-not-allowed opacity-50" : ""}`}
    >
      <span
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 transition-colors ${
          kindleSelect.checked
            ? "border-rose-600 bg-rose-600 text-white dark:border-rose-500 dark:bg-rose-500"
            : "border-zinc-400 bg-white dark:border-zinc-500 dark:bg-zinc-900"
        }`}
      >
        {kindleSelect.checked ? (
          <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden />
        ) : null}
      </span>
    </button>
  );
}

type NewsKindleBasketContextValue = {
  selectMode: boolean;
  toggleSelectMode: () => void;
  entries: NewsKindleBasketEntry[];
  basketCount: number;
  atMax: boolean;
  toggleEngoo: (masterId: string) => void;
  toggleGuardian: (item: GuardianListItem) => void;
  toggleBongda: (item: { url: string; title: string }) => void;
  isBongdaSelected: (url: string) => boolean;
  toggleVnexpress: (item: { url: string; title: string }) => void;
  isVnexpressSelected: (url: string) => boolean;
  isEngooSelected: (masterId: string) => boolean;
  isGuardianSelected: (id: string) => boolean;
  clearBasket: () => void;
  exportBasket: (clickEvent?: React.MouseEvent) => Promise<void>;
  exportBusy: boolean;
  exportError: string | null;
  clearExportError: () => void;
};

const NewsKindleBasketContext =
  createContext<NewsKindleBasketContextValue | null>(null);

function initialBasketState(): {
  selectMode: boolean;
  entries: NewsKindleBasketEntry[];
} {
  const snap = loadNewsKindleBasketSnapshot();
  if (!snap) return { selectMode: false, entries: [] };
  return {
    selectMode: snap.selectMode || snap.entries.length > 0,
    entries: snap.entries,
  };
}

export function NewsKindleBasketProvider({ children }: { children: ReactNode }) {
  const { t, locale } = useI18n();
  const [basketBoot] = useState(() => initialBasketState());
  const [selectMode, setSelectMode] = useState(basketBoot.selectMode);
  const [entries, setEntries] = useState<NewsKindleBasketEntry[]>(
    basketBoot.entries,
  );
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    saveNewsKindleBasketSnapshot(selectMode, entries);
  }, [selectMode, entries]);

  const basketCount = entries.length;
  const atMax = basketCount >= KINDLE_EPUB_MAX_ARTICLES;

  const toggleSelectMode = useCallback(() => {
    setSelectMode((prev) => !prev);
  }, []);

  const pushOrRemove = useCallback((entry: NewsKindleBasketEntry) => {
    const key = basketEntryKey(entry);
    setEntries((prev) => {
      const idx = prev.findIndex((e) => basketEntryKey(e) === key);
      if (idx >= 0) return prev.filter((_, i) => i !== idx);
      if (prev.length >= KINDLE_EPUB_MAX_ARTICLES) return prev;
      return [...prev, entry];
    });
  }, []);

  const toggleEngoo = useCallback(
    (masterId: string) => {
      pushOrRemove({ kind: "engoo", masterId });
    },
    [pushOrRemove],
  );

  const toggleGuardian = useCallback(
    (item: GuardianListItem) => {
      pushOrRemove({ kind: "guardian", item });
    },
    [pushOrRemove],
  );

  const toggleBongda = useCallback(
    (item: { url: string; title: string }) => {
      pushOrRemove({ kind: "bongda", url: item.url, title: item.title });
    },
    [pushOrRemove],
  );

  const isBongdaSelected = useCallback(
    (url: string) => entries.some((e) => e.kind === "bongda" && e.url === url),
    [entries],
  );

  const toggleVnexpress = useCallback(
    (item: { url: string; title: string }) => {
      pushOrRemove({ kind: "vnexpress", url: item.url, title: item.title });
    },
    [pushOrRemove],
  );

  const isVnexpressSelected = useCallback(
    (url: string) => entries.some((e) => e.kind === "vnexpress" && e.url === url),
    [entries],
  );

  const isEngooSelected = useCallback(
    (masterId: string) =>
      entries.some((e) => e.kind === "engoo" && e.masterId === masterId),
    [entries],
  );

  const isGuardianSelected = useCallback(
    (id: string) =>
      entries.some((e) => e.kind === "guardian" && e.item.id === id),
    [entries],
  );

  const clearBasket = useCallback(() => {
    setEntries([]);
    setSelectMode(false);
    clearNewsKindleBasketSnapshot();
  }, []);

  const clearExportError = useCallback(() => {
    setExportError(null);
  }, []);

  const exportBasket = useCallback(
    async (clickEvent?: MouseEvent) => {
      setExportError(null);
      if (entries.length === 0) {
        setExportError(t("dailyNewsKindlePickArticles"));
        return;
      }
      setExportBusy(true);
      try {
        const snapshot = [...entries];
        const chapters = await fetchArticlesForBasketEntriesDetailed(snapshot);
        if (chapters.length === 0) {
          setExportError(t("dailyNewsKindleNothingLoaded"));
          return;
        }
        const articles = chapters.map((c) => c.article);
        const bookTitle = kindleDailyNewsBookTitle(locale);
        const blob = await buildKindleEpubBlob(articles, bookTitle, "mixed");
        const day = appLocalDateYmd().replace(/-/g, "");
        const fallbackStem = `news-reading-${day}`;
        const defaultStem = kindleDefaultEpubStem(bookTitle, fallbackStem);
        let stem = defaultStem;
        if (
          clickEvent?.shiftKey &&
          typeof window !== "undefined"
        ) {
          const raw = window.prompt(
            t("dailyNewsKindleFilenamePrompt"),
            defaultStem,
          );
          if (raw === null) {
            return;
          }
          stem = sanitizeKindleEpubStem(raw) || defaultStem;
        }
        triggerEpubDownload(blob, `${stem}.epub`);
        const exportedAtIso = new Date().toISOString();
        const filename = `${stem}.epub`;
        const items = chapters.map((c) => ({
          title: c.article.title,
          url: c.article.sourceUrl,
          source: c.source,
        }));
        if (getAuthToken()) {
          const res = await authFetch("/api/news/kindle-exports", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ exportedAtIso, filename, items }),
          });
          if (!res.ok) {
            console.error("[kindle-export] POST failed", res.status);
          }
          window.dispatchEvent(new Event(KINDLE_EXPORT_HISTORY_UPDATED_EVENT));
        } else {
          appendKindleExportRecord({
            exportedAtIso,
            filename,
            items,
          });
        }
        setEntries([]);
        setSelectMode(false);
        clearNewsKindleBasketSnapshot();
      } catch {
        setExportError(t("dailyNewsKindleExportFailed"));
      } finally {
        setExportBusy(false);
      }
    },
    [entries, locale, t],
  );

  const value = useMemo(
    () =>
      ({
        selectMode,
        toggleSelectMode,
        entries,
        basketCount,
        atMax,
        toggleEngoo,
        toggleGuardian,
        toggleBongda,
        isBongdaSelected,
        toggleVnexpress,
        isVnexpressSelected,
        isEngooSelected,
        isGuardianSelected,
        clearBasket,
        exportBasket,
        exportBusy,
        exportError,
        clearExportError,
      }) satisfies NewsKindleBasketContextValue,
    [
      selectMode,
      toggleSelectMode,
      entries,
      basketCount,
      atMax,
      toggleEngoo,
      toggleGuardian,
      toggleBongda,
      isBongdaSelected,
      toggleVnexpress,
      isVnexpressSelected,
      isEngooSelected,
      isGuardianSelected,
      clearBasket,
      exportBasket,
      exportBusy,
      exportError,
      clearExportError,
    ],
  );

  return (
    <NewsKindleBasketContext.Provider value={value}>
      {children}
    </NewsKindleBasketContext.Provider>
  );
}

export function useNewsKindleBasket(): NewsKindleBasketContextValue {
  const ctx = useContext(NewsKindleBasketContext);
  if (!ctx) {
    throw new Error(
      "useNewsKindleBasket must be used within NewsKindleBasketProvider",
    );
  }
  return ctx;
}
