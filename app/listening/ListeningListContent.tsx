"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, ListMusic } from "lucide-react";
import { getListeningTest, listeningSets } from "@/lib/listening-data";
import { hasTestContent } from "@/lib/listening-part-content";
import {
  LISTENING_PART_COUNT,
  countListeningCompletedParts,
  getListeningHubStatus,
  getListeningProgressMap,
  getPublicListeningList,
  listeningHubBadgeClass,
  listeningHubRowClass,
  type PublicListeningListItem,
  type ListeningProgressEntry,
} from "@/lib/listening-progress";
import { useI18n } from "@/components/i18n-provider";

function progressKey(setId: string, testId: string) {
  return `${setId}:${testId}`;
}

function formatHubMeta(
  entry: ListeningProgressEntry | undefined,
  t: (key: import("@/lib/i18n").TranslationKey) => string,
): { action: string; detail: string | null } {
  const status = getListeningHubStatus(entry);
  if (status === "not_started" || !entry) {
    return { action: t("start"), detail: null };
  }
  if (status === "in_progress") {
    const parts = countListeningCompletedParts(entry.partsCompleted);
    return {
      action: t("ieltsExamContinue"),
      detail: t("ieltsExamProgressParts")
        .replace("{n}", String(parts))
        .replace("{total}", String(LISTENING_PART_COUNT)),
    };
  }
  const score =
    entry.correctCount != null && entry.totalCount != null
      ? t("ieltsExamProgressScore")
          .replace("{correct}", String(entry.correctCount))
          .replace("{total}", String(entry.totalCount))
      : null;
  const band =
    entry.band != null
      ? t("bandN").replace("{n}", String(entry.band))
      : null;
  const detail = [score, band].filter(Boolean).join(" · ") || null;
  return { action: t("ieltsExamReview"), detail };
}

function publicLabel(item: PublicListeningListItem) {
  const test = getListeningTest(item.setId, item.testId);
  if (!test) return `${item.setId} · ${item.testId}`;
  return `${test.set.examLabel} – ${test.label}`;
}

export function ListeningListContent() {
  const { t } = useI18n();
  const [progressMap, setProgressMap] = useState<
    Map<string, ListeningProgressEntry>
  >(new Map());
  const [publicList, setPublicList] = useState<PublicListeningListItem[]>([]);

  useEffect(() => {
    let cancelled = false;
    void getListeningProgressMap().then((map) => {
      if (!cancelled) setProgressMap(map);
    });
    void getPublicListeningList().then((list) => {
      if (!cancelled) setPublicList(list);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="space-y-8">
      {publicList.length > 0 ? (
        <div className="space-y-3">
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {t("writingPublicSubmissions")}
          </h2>
          <ul className="flex flex-col gap-2">
            {publicList.map((item) => (
              <li key={`${item.username}:${item.setId}:${item.testId}`}>
                <Link
                  href={`/listening/${item.setId}/${item.testId}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-sm font-medium text-zinc-800 transition hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
                >
                  <span className="truncate">
                    {t("writingViewByUser")
                      .replace("{user}", item.username)
                      .replace("{test}", publicLabel(item))}
                  </span>
                  <span className="shrink-0 text-xs text-zinc-500 dark:text-zinc-400">
                    {item.highlightCount > 0
                      ? `${item.highlightCount} notes`
                      : item.submittedAt
                        ? t("ieltsExamReview")
                        : t("ieltsExamContinue")}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-600 dark:text-zinc-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400" aria-hidden />
          {t("ieltsExamLegendInProgress")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" aria-hidden />
          {t("ieltsExamLegendStrong")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-lime-500" aria-hidden />
          {t("ieltsExamLegendMid")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-orange-500" aria-hidden />
          {t("ieltsExamLegendWeak")}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <ListMusic className="h-5 w-5 text-zinc-500 dark:text-zinc-400" />
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          {t("cambridgeTestSets")}
        </h2>
      </div>

      <ul className="flex flex-col gap-4">
        {listeningSets.map((set) => (
          <li
            key={set.id}
            className="flex flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                {set.examLabel}
              </p>
              <h3 className="mt-1 text-base font-semibold text-zinc-900 dark:text-zinc-100">
                {set.title}
              </h3>
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                {t("testsAvailable")
                  .replace(
                    "{count}",
                    String(
                      set.tests.filter((te) => hasTestContent(set.id, te.id))
                        .length,
                    ),
                  )
                  .replace("{total}", String(set.tests.length))}
              </p>
            </div>
            <div className="mt-4 space-y-2">
              {set.tests.map((test) => {
                const enabled = hasTestContent(set.id, test.id);
                const entry = progressMap.get(progressKey(set.id, test.id));
                const status = getListeningHubStatus(entry);
                const { action, detail } = formatHubMeta(entry, t);
                const done =
                  status !== "not_started" && status !== "in_progress";

                return enabled ? (
                  <Link
                    key={test.id}
                    href={`/listening/${set.id}/${test.id}`}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition ${listeningHubRowClass(status)}`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {done ? (
                        <Check
                          className="h-3.5 w-3.5 shrink-0 opacity-80"
                          aria-hidden
                        />
                      ) : null}
                      <span className="truncate">
                        {set.examLabel} – {test.label}
                      </span>
                    </span>
                    <span
                      className={`shrink-0 text-right text-xs leading-tight ${listeningHubBadgeClass(status)}`}
                    >
                      <span className="block">{action}</span>
                      {detail ? (
                        <span className="block font-normal opacity-90">
                          {detail}
                        </span>
                      ) : null}
                    </span>
                  </Link>
                ) : (
                  <div
                    key={test.id}
                    className="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-100/80 px-3 py-2 text-sm font-medium text-zinc-400 dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-500"
                  >
                    <span>
                      {set.examLabel} – {test.label}
                    </span>
                    <span className="text-xs">{t("none")}</span>
                  </div>
                );
              })}
            </div>
          </li>
        ))}
      </ul>
      </div>
    </section>
  );
}
