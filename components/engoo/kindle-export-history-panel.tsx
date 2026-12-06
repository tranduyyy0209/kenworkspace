"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronRight, Loader2, Trash2 } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { authFetch, useAuth } from "@/lib/auth-context";
import type { TranslationKey } from "@/lib/i18n";
import {
  KINDLE_EXPORT_HISTORY_STORAGE_KEY,
  KINDLE_EXPORT_HISTORY_UPDATED_EVENT,
  clearKindleExportHistory,
  kindleExportCalendarDay,
  loadKindleExportHistory,
  type KindleExportHistoryRecord,
  type KindleExportHistorySource,
} from "@/lib/kindle-export-history";
import { kindleExportItemReaderHref } from "@/lib/kindle-export-history-read-url";

function sourceLabel(
  t: (key: TranslationKey) => string,
  source: KindleExportHistorySource,
): string {
  switch (source) {
    case "guardian":
      return t("dailyNewsSourceGuardian");
    case "hbr":
      return "HBR";
    case "bongda":
      return t("dailyNewsSourceBongda");
    case "vnexpress":
      return t("dailyNewsSourceVnexpress");
    default:
      return t("dailyNewsSourceEngoo");
  }
}

function formatExportTime(iso: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-US", {
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function formatDayHeading(day: string, locale: string): string {
  try {
    const [y, m, d] = day.split("-").map(Number);
    const dt = new Date(y, (m ?? 1) - 1, d ?? 1);
    return new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-US", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    }).format(dt);
  } catch {
    return day;
  }
}

export function KindleExportHistoryPanel() {
  const { t, locale } = useI18n();
  const { user, isLoading: authLoading } = useAuth();
  const [records, setRecords] = useState<KindleExportHistoryRecord[]>([]);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (typeof window === "undefined") return;
    if (authLoading) return;
    if (user) {
      setRemoteLoading(true);
      setLoadError(null);
      try {
        const res = await authFetch("/api/news/kindle-exports");
        if (!res.ok) {
          setLoadError(t("dailyNewsKindleExportHistoryLoadError"));
          setRecords([]);
          return;
        }
        const data = (await res.json()) as {
          batches?: KindleExportHistoryRecord[];
        };
        setRecords(Array.isArray(data.batches) ? data.batches : []);
      } finally {
        setRemoteLoading(false);
      }
    } else {
      setLoadError(null);
      setRecords(loadKindleExportHistory());
    }
  }, [user, authLoading, t]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (!user && e.key === KINDLE_EXPORT_HISTORY_STORAGE_KEY) {
        void refresh();
      }
    };
    const onUpdated = () => {
      void refresh();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(KINDLE_EXPORT_HISTORY_UPDATED_EVENT, onUpdated);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(
        KINDLE_EXPORT_HISTORY_UPDATED_EVENT,
        onUpdated,
      );
    };
  }, [refresh, user]);

  const byDay = useMemo(() => {
    const map = new Map<string, KindleExportHistoryRecord[]>();
    for (const r of records) {
      const day = kindleExportCalendarDay(r.exportedAtIso);
      const list = map.get(day) ?? [];
      list.push(r);
      map.set(day, list);
    }
    const days = [...map.keys()].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
    return days.map((day) => ({
      day,
      batches: (map.get(day) ?? []).sort((x, y) =>
        x.exportedAtIso < y.exportedAtIso ? 1 : -1,
      ),
    }));
  }, [records]);

  const onClear = async () => {
    if (
      typeof window !== "undefined" &&
      !window.confirm(t("dailyNewsKindleExportHistoryConfirmClear"))
    ) {
      return;
    }
    if (user) {
      const res = await authFetch("/api/news/kindle-exports", {
        method: "DELETE",
      });
      if (!res.ok) {
        setLoadError(t("dailyNewsKindleExportHistoryLoadError"));
      }
      await refresh();
    } else {
      clearKindleExportHistory();
      await refresh();
    }
  };

  const showInitialSpinner =
    authLoading || (Boolean(user) && remoteLoading && records.length === 0);

  return (
    <div className="min-h-screen w-full bg-[#F6F7F9] pb-16 font-sans text-[#111827] dark:bg-zinc-950 dark:text-zinc-100">
      <header className="mx-auto mb-6 max-w-3xl px-4 pt-8 sm:px-6">
        <div className="rounded-2xl border border-zinc-200/90 bg-white px-5 py-6 shadow-md shadow-zinc-200/40 ring-1 ring-black/[0.03] dark:border-zinc-800 dark:bg-zinc-900/90 dark:shadow-none dark:ring-white/[0.04]">
          <div className="border-l-4 border-l-rose-600 pl-3 dark:border-l-rose-500">
            <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-zinc-50">
              {t("dailyNewsSourceExports")}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              {t("dailyNewsKindleExportHistoryIntro")}
            </p>
          </div>
          {records.length > 0 && !remoteLoading ? (
            <button
              type="button"
              onClick={() => void onClear()}
              className="mt-5 inline-flex items-center gap-2 rounded-xl border border-zinc-200/90 bg-zinc-50 px-4 py-2 text-sm font-semibold text-zinc-800 transition hover:bg-zinc-100 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
            >
              <Trash2 className="h-4 w-4 shrink-0" aria-hidden />
              {t("dailyNewsKindleExportHistoryClear")}
            </button>
          ) : null}
        </div>
      </header>

      <div className="mx-auto max-w-3xl space-y-10 px-4 sm:px-6">
        {loadError ? (
          <p
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-100"
            role="alert"
          >
            {loadError}
          </p>
        ) : null}
        {showInitialSpinner ? (
          <div className="flex justify-center py-16">
            <Loader2
              className="h-8 w-8 animate-spin text-zinc-400"
              aria-hidden
            />
          </div>
        ) : byDay.length === 0 ? (
          <p className="rounded-xl border border-dashed border-zinc-300 bg-white/80 px-5 py-10 text-center text-sm text-zinc-600 dark:border-zinc-600 dark:bg-zinc-900/50 dark:text-zinc-400">
            {t("dailyNewsKindleExportHistoryEmpty")}
          </p>
        ) : (
          byDay.map(({ day, batches }) => (
            <section key={day} aria-labelledby={`export-day-${day}`}>
              <h2
                id={`export-day-${day}`}
                className="mb-4 text-lg font-bold text-zinc-900 dark:text-zinc-50"
              >
                {formatDayHeading(day, locale)}
              </h2>
              <ul className="space-y-6">
                {batches.map((batch) => (
                  <li
                    key={batch.id}
                    className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-sm dark:border-zinc-700 dark:bg-zinc-900"
                  >
                    <div className="border-b border-zinc-100 px-4 py-3 dark:border-zinc-800">
                      <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">
                        <time dateTime={batch.exportedAtIso}>
                          {formatExportTime(batch.exportedAtIso, locale)}
                        </time>
                        <span className="font-normal text-zinc-400 dark:text-zinc-500">
                          {" "}
                          ·{" "}
                        </span>
                        <span className="break-all">{batch.filename}</span>
                      </p>
                    </div>
                    <ol className="divide-y divide-zinc-100 dark:divide-zinc-800">
                      {batch.items.map((item, idx) => (
                        <li
                          key={`${batch.id}-${idx}-${item.url}`}
                          className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
                        >
                          <div className="min-w-0 flex-1">
                            {(() => {
                              const href = kindleExportItemReaderHref({
                                url: item.url,
                                source: item.source,
                                title: item.title,
                              });
                              const className =
                                "inline-flex items-start gap-1.5 font-medium text-rose-700 underline decoration-rose-300 underline-offset-2 hover:text-rose-800 dark:text-rose-300 dark:hover:text-rose-200";
                              const label = (
                                <>
                                  <span className="break-words">
                                    {item.title}
                                  </span>
                                  <ChevronRight
                                    className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-70"
                                    aria-hidden
                                  />
                                </>
                              );
                              if (/^https?:\/\//i.test(href)) {
                                return (
                                  <a
                                    href={href}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className={className}
                                  >
                                    {label}
                                  </a>
                                );
                              }
                              return (
                                <Link href={href} className={className}>
                                  {label}
                                </Link>
                              );
                            })()}
                            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                              {sourceLabel(t, item.source)}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </div>
  );
}
