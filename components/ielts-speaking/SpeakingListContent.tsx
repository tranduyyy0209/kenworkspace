"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, ListMusic } from "lucide-react";
import { speakingCamSets } from "@/lib/speaking-cam-data";
import { hasSpeakingCamContent } from "@/lib/speaking-cam-content";
import {
  getSpeakingCamHubMap,
  speakingCamHubBadgeClass,
  speakingCamHubRowClass,
  speakingCamProgressKey,
  type SpeakingCamHubEntry,
} from "@/lib/speaking-cam-hub-progress";
import { useI18n } from "@/components/i18n-provider";
import type { TranslationKey } from "@/lib/i18n";

function formatHubMeta(
  entry: SpeakingCamHubEntry | undefined,
  t: (key: TranslationKey) => string,
): { action: string; detail: string | null } {
  if (!entry || entry.status === "not_started") {
    return { action: t("start"), detail: null };
  }
  if (entry.hasMockSession) {
    const band =
      entry.mockOverallBand != null
        ? t("bandN").replace("{n}", String(entry.mockOverallBand))
        : null;
    return {
      action: t("ieltsExamReview"),
      detail: band
        ? t("speakingCamHubMockDone").replace("{band}", band)
        : t("speakingCamHubMockDoneShort"),
    };
  }
  if (entry.practiceComplete && entry.practiceOverallBand != null) {
    const band = t("bandN").replace("{n}", String(entry.practiceOverallBand));
    return {
      action: t("ieltsExamReview"),
      detail: t("speakingCamHubPracticeDone").replace("{band}", band),
    };
  }
  if (entry.status === "in_progress") {
    return {
      action: t("ieltsExamContinue"),
      detail: t("speakingCamHubProgress")
        .replace("{n}", String(entry.recordedCount))
        .replace("{total}", String(entry.totalCount)),
    };
  }
  return {
    action: t("ieltsExamReview"),
    detail: t("speakingCamHubAllRecorded")
      .replace("{n}", String(entry.totalCount)),
  };
}

export function SpeakingListContent() {
  const { t } = useI18n();
  const [progressMap, setProgressMap] = useState<
    Map<string, SpeakingCamHubEntry>
  >(new Map());

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      void getSpeakingCamHubMap().then((map) => {
        if (!cancelled) setProgressMap(map);
      });
    };
    load();
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-600 dark:text-zinc-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400" aria-hidden />
          {t("ieltsExamLegendInProgress")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" aria-hidden />
          {t("speakingCamHubLegendDone")}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <ListMusic className="h-5 w-5 text-zinc-500 dark:text-zinc-400" />
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          {t("cambridgeTestSets")}
        </h2>
      </div>

      <ul className="flex flex-col gap-4">
        {speakingCamSets.map((set) => (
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
                      set.tests.filter((te) =>
                        hasSpeakingCamContent(set.id, te.id),
                      ).length,
                    ),
                  )
                  .replace("{total}", String(set.tests.length))}
              </p>
            </div>
            <div className="mt-4 space-y-2">
              {set.tests.map((test) => {
                const enabled = hasSpeakingCamContent(set.id, test.id);
                const entry = progressMap.get(
                  speakingCamProgressKey(set.id, test.id),
                );
                const { action, detail } = formatHubMeta(entry, t);
                const done =
                  entry?.hasMockSession ||
                  entry?.status === "done_strong" ||
                  entry?.status === "done_mid" ||
                  entry?.status === "done_weak";

                return enabled ? (
                  <Link
                    key={test.id}
                    href={`/ielts-speaking/cam/${set.id}/${test.id}`}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition ${speakingCamHubRowClass(entry?.status ?? "not_started")}`}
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
                      className={`shrink-0 text-right text-xs leading-tight ${speakingCamHubBadgeClass(entry?.status ?? "not_started")}`}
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
    </section>
  );
}
