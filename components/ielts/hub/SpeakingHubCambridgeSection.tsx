"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, ChevronDown, ChevronRight } from "lucide-react";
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
    detail: t("speakingCamHubAllRecorded").replace(
      "{n}",
      String(entry.totalCount),
    ),
  };
}

export function SpeakingHubCambridgeSection() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [expandedSetId, setExpandedSetId] = useState<string | null>(null);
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

  const visibleSets = speakingCamSets.filter((set) =>
    set.tests.some((test) => hasSpeakingCamContent(set.id, test.id)),
  );

  return (
    <section className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left"
      >
        <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          {t("speakingHubCambridgeTests")}
        </span>
        {open ? (
          <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" />
        ) : (
          <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" />
        )}
      </button>

      {open ? (
        <div className="border-t border-zinc-100 px-3 pb-3 pt-2 dark:border-zinc-800">
          <div className="mb-2 flex flex-wrap items-center gap-3 text-[10px] text-zinc-500 dark:text-zinc-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-amber-400" aria-hidden />
              {t("ieltsExamLegendInProgress")}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden />
              {t("speakingCamHubLegendDone")}
            </span>
          </div>
          <p className="mb-2 text-[11px] text-zinc-500 dark:text-zinc-400">
            {t("speakingHubCambridgeHint")}
          </p>
          <ul className="space-y-1">
            {visibleSets.map((set) => {
              const enabledTests = set.tests.filter((test) =>
                hasSpeakingCamContent(set.id, test.id),
              );
              const setExpanded = expandedSetId === set.id;
              return (
                <li key={set.id}>
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedSetId((id) => (id === set.id ? null : set.id))
                    }
                    className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:text-zinc-200 dark:hover:bg-zinc-800/60"
                  >
                    <span>{set.examLabel.replace(" Academic", "")}</span>
                    <span className="text-[10px] font-normal text-zinc-400">
                      {t("speakingHubCambridgeTestCount").replace(
                        "{n}",
                        String(enabledTests.length),
                      )}
                    </span>
                  </button>
                  {setExpanded ? (
                    <ul className="mb-1 ml-2 space-y-1 border-l border-zinc-100 pl-2 dark:border-zinc-800">
                      {enabledTests.map((test) => {
                        const entry = progressMap.get(
                          speakingCamProgressKey(set.id, test.id),
                        );
                        const { action, detail } = formatHubMeta(entry, t);
                        const done =
                          entry?.hasMockSession ||
                          entry?.status === "done_strong" ||
                          entry?.status === "done_mid" ||
                          entry?.status === "done_weak";

                        return (
                          <li key={test.id}>
                            <Link
                              href={`/ielts-speaking/cam/${set.id}/${test.id}`}
                              className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${speakingCamHubRowClass(entry?.status ?? "not_started")}`}
                            >
                              <span className="flex min-w-0 items-center gap-1.5">
                                {done ? (
                                  <Check
                                    className="h-3 w-3 shrink-0 opacity-80"
                                    aria-hidden
                                  />
                                ) : null}
                                <span className="truncate">{test.label}</span>
                              </span>
                              <span
                                className={`shrink-0 text-right text-[10px] leading-tight ${speakingCamHubBadgeClass(entry?.status ?? "not_started")}`}
                              >
                                <span className="block">{action}</span>
                                {detail ? (
                                  <span className="block font-normal opacity-90">
                                    {detail}
                                  </span>
                                ) : null}
                              </span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
