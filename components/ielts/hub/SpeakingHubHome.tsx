"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ClipboardList, Play, Shuffle } from "lucide-react";
import {
  fetchSpeakingHubHome,
  formatSpeakingHubBand,
  formatSpeakingHubWhen,
  type SpeakingHubHomeData,
} from "@/lib/speaking-hub-home";
import { getTopics } from "@/lib/ielts-speaking-storage";
import { useI18n } from "@/components/i18n-provider";

const SpeakingHubTopicsSectionLazy = dynamic(
  () =>
    import("@/components/ielts/hub/SpeakingHubTopicsSection").then((m) => ({
      default: m.SpeakingHubTopicsSection,
    })),
  {
    ssr: false,
    loading: () => <p className="text-xs text-zinc-500">Loading topics…</p>,
  },
);

const SpeakingHubCambridgeSectionLazy = dynamic(
  () =>
    import("@/components/ielts/hub/SpeakingHubCambridgeSection").then((m) => ({
      default: m.SpeakingHubCambridgeSection,
    })),
  { ssr: false, loading: () => null },
);

export function SpeakingHubHome() {
  const { t } = useI18n();
  const [hubData, setHubData] = useState<SpeakingHubHomeData>({
    continueSession: null,
    recentRecordings: [],
  });

  const [randomTopicHint, setRandomTopicHint] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      void fetchSpeakingHubHome().then((data) => {
        if (!cancelled) setHubData(data);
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

  async function handleRandomTopic() {
    setRandomTopicHint(null);
    try {
      const topics = await getTopics();
      if (topics.length === 0) {
        setRandomTopicHint(t("speakingHubRandomTopicEmpty"));
        return;
      }
      const pick = topics[Math.floor(Math.random() * topics.length)]!;
      window.location.href = `/ielts-speaking/${pick.id}`;
    } catch {
      /* ignore */
    }
  }

  return (
    <div className="min-w-0 space-y-5">
      <div className="min-w-0">
        <h1 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50 sm:text-base">
          {t("ieltsSpeaking")}
        </h1>
        <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
          {t("speakingHubIntro")}
        </p>
      </div>

      <section className="space-y-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
          {t("speakingHubQuickActions")}
        </h2>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Link
            href="/ielts-speaking/exam"
            className="flex flex-col gap-1 rounded-xl border border-zinc-900 bg-zinc-900 px-3 py-3 text-white transition hover:bg-zinc-800 dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
          >
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
              <ClipboardList className="h-4 w-4" />
              {t("speakingHubMockExam")}
            </span>
            <span className="text-[10px] leading-snug text-zinc-300 dark:text-zinc-600">
              {t("speakingHubMockExamHint")}
            </span>
          </Link>

          <button
            type="button"
            onClick={() => void handleRandomTopic()}
            className="flex flex-col gap-1 rounded-xl border border-zinc-200 bg-white px-3 py-3 text-left transition hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:border-zinc-600"
          >
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              <Shuffle className="h-4 w-4" />
              {t("speakingHubRandomTopic")}
            </span>
            <span className="text-[10px] leading-snug text-zinc-500 dark:text-zinc-400">
              {t("speakingHubRandomTopicHint")}
            </span>
          </button>

          {hubData.continueSession ? (
            <Link
              href={hubData.continueSession.href}
              className="flex flex-col gap-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-3 text-left transition hover:border-amber-300 dark:border-amber-900/50 dark:bg-amber-950/30"
            >
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-900 dark:text-amber-200">
                <Play className="h-4 w-4" />
                {t("speakingHubContinueSession")}
              </span>
              <span className="truncate text-xs font-medium text-amber-800 dark:text-amber-300">
                {hubData.continueSession.label}
              </span>
              {hubData.continueSession.detail ? (
                <span className="text-[10px] text-amber-700/80 dark:text-amber-400/80">
                  {hubData.continueSession.detail}
                </span>
              ) : null}
            </Link>
          ) : (
            <div className="flex flex-col gap-1 rounded-xl border border-dashed border-zinc-200 bg-zinc-50/50 px-3 py-3 dark:border-zinc-700 dark:bg-zinc-800/30">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-400">
                <Play className="h-4 w-4" />
                {t("speakingHubContinueSession")}
              </span>
              <span className="text-[10px] text-zinc-400">
                {t("speakingHubContinueEmpty")}
              </span>
            </div>
          )}
        </div>
        {randomTopicHint ? (
          <p className="text-[11px] text-amber-700 dark:text-amber-300">
            {randomTopicHint}
          </p>
        ) : null}
      </section>

      <SpeakingHubTopicsSectionLazy />

      {hubData.recentRecordings.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {t("speakingHubRecordingHistory")}
          </h2>
          <ul className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-700 dark:bg-zinc-900">
            {hubData.recentRecordings.map((row) => {
              const bandLabel = formatSpeakingHubBand(row.band);
              const when = formatSpeakingHubWhen(row.whenIso);
              return (
                <li key={`${row.href}|${row.whenIso}|${row.label}`}>
                  <Link
                    href={row.href}
                    className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm transition hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
                  >
                    <span className="min-w-0 truncate font-medium text-zinc-900 dark:text-zinc-100">
                      {row.label}
                    </span>
                    <span className="shrink-0 text-right text-xs">
                      {bandLabel ? (
                        <span className="font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                          {t("ieltsHubOverallBand").replace("{band}", bandLabel)}
                        </span>
                      ) : null}
                      {when ? (
                        <span className="block text-[10px] text-zinc-400">
                          {t("ieltsHubLastAttempt").replace("{when}", when)}
                        </span>
                      ) : null}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <SpeakingHubCambridgeSectionLazy />
    </div>
  );
}
