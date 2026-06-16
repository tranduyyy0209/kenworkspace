"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ClipboardList,
  Mic,
  Pencil,
  Play,
  Plus,
  Shuffle,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  fetchSpeakingHubHome,
  formatSpeakingHubBand,
  formatSpeakingHubWhen,
  type SpeakingHubHomeData,
} from "@/lib/speaking-hub-home";
import { addTopic, deleteTopic, getTopics, updateTopic } from "@/lib/ielts-speaking-storage";
import { useI18n } from "@/components/i18n-provider";
import { ieltsHubCoverFromPool } from "@/lib/ielts-hub-cover-pool";
import {
  ieltsHubCoverGradient,
  ieltsHubCoverInitial,
} from "@/lib/ielts-hub-cover";
import type { TranslationKey } from "@/lib/i18n";

function coverHostAllowed(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return (
      host === "engnovate.com" ||
      host === "upload.wikimedia.org" ||
      host === "suijm9clouobj.vcdn.cloud" ||
      host === "images.unsplash.com"
    );
  } catch {
    return false;
  }
}

function SpeakingCustomTopicCard({
  href,
  title,
  subtitle,
  seed,
  badge,
}: {
  href: string;
  title: string;
  subtitle: string;
  seed: string;
  badge: string;
}) {
  const coverUrl = ieltsHubCoverFromPool(seed, []);
  const showCover = coverUrl && coverHostAllowed(coverUrl);
  const gradient = ieltsHubCoverGradient(seed);
  const initial = ieltsHubCoverInitial(title);

  return (
    <Link
      href={href}
      className="group flex h-full w-[min(100%,200px)] shrink-0 flex-col overflow-hidden rounded-xl border border-white/80 bg-white/90 shadow-sm backdrop-blur-sm transition hover:border-sky-200 hover:shadow-md dark:border-zinc-700/80 dark:bg-zinc-900/90 dark:hover:border-sky-500/40 sm:w-[200px]"
    >
      <div className="relative aspect-[5/3] overflow-hidden bg-zinc-100 dark:bg-zinc-800">
        {showCover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={coverUrl}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <>
            <div
              className={`absolute inset-0 bg-gradient-to-br ${gradient}`}
              aria-hidden
            />
            <div
              className="absolute inset-0 flex items-center justify-center text-3xl font-bold text-white/25"
              aria-hidden
            >
              {initial}
            </div>
          </>
        )}
        <span className="absolute left-2 top-2 max-w-[calc(100%-1rem)] truncate rounded bg-sky-600/95 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white shadow-sm ring-1 ring-white/10 backdrop-blur-sm">
          {badge}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-0.5 p-2.5">
        <h3 className="line-clamp-2 text-xs font-semibold leading-snug text-zinc-900 dark:text-zinc-100">
          {title}
        </h3>
        <p className="text-[10px] text-zinc-500 dark:text-zinc-400">{subtitle}</p>
      </div>
    </Link>
  );
}

export function SpeakingHubHeroSection() {
  const { t } = useI18n();
  const [hubData, setHubData] = useState<SpeakingHubHomeData>({
    continueSession: null,
    recentRecordings: [],
  });
  const [randomTopicHint, setRandomTopicHint] = useState<string | null>(null);
  const [addingTopic, setAddingTopic] = useState(false);
  const [newTopicName, setNewTopicName] = useState("");
  const [topicsVersion, setTopicsVersion] = useState(0);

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

  async function handleAddTopic() {
    const name = newTopicName.trim();
    if (!name) return;
    try {
      await addTopic(name);
      setNewTopicName("");
      setAddingTopic(false);
      setTopicsVersion((v) => v + 1);
    } catch {
      /* ignore */
    }
  }

  async function handleDeleteTopic(id: string) {
    if (
      typeof window !== "undefined" &&
      !window.confirm(t("confirmDeleteTopic"))
    ) {
      return;
    }
    try {
      await deleteTopic(id);
      setTopicsVersion((v) => v + 1);
    } catch {
      /* ignore */
    }
  }

  async function handleRenameTopic(id: string, name: string) {
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      await updateTopic(id, { name: trimmed });
      setTopicsVersion((v) => v + 1);
    } catch {
      /* ignore */
    }
  }

  return (
    <div className="space-y-4">
      <section className="relative overflow-hidden rounded-xl border border-sky-200/70 bg-gradient-to-br from-sky-50 via-white to-indigo-50/80 p-4 shadow-sm dark:border-sky-500/20 dark:from-sky-950/40 dark:via-zinc-900 dark:to-indigo-950/20 sm:p-5">
        <div
          className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full bg-sky-400/10 blur-2xl dark:bg-sky-500/15"
          aria-hidden
        />

        <div className="relative flex flex-col gap-4">
          <div className="flex items-start gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-sky-600 text-white shadow-md shadow-sky-500/25">
              <Mic className="h-4 w-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <h1 className="text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-lg">
                {t("ieltsSpeaking")}
              </h1>
              <p className="mt-1 max-w-2xl text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
                {t("speakingHubIntro")}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Link
              href="/ielts-speaking/exam"
              className="flex flex-col gap-1 rounded-xl border border-sky-700 bg-gradient-to-br from-sky-600 to-sky-700 px-3 py-3 text-white shadow-md shadow-sky-600/20 transition hover:from-sky-500 hover:to-sky-600"
            >
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                <ClipboardList className="h-4 w-4" />
                {t("speakingHubMockExam")}
              </span>
              <span className="text-[10px] leading-snug text-sky-100">
                {t("speakingHubMockExamHint")}
              </span>
            </Link>

            <button
              type="button"
              onClick={() => void handleRandomTopic()}
              className="flex flex-col gap-1 rounded-xl border border-white/80 bg-white/90 px-3 py-3 text-left shadow-sm backdrop-blur-sm transition hover:border-sky-200 hover:bg-white dark:border-zinc-700 dark:bg-zinc-900/90 dark:hover:border-sky-500/40"
            >
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                <Shuffle className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                {t("speakingHubRandomTopic")}
              </span>
              <span className="text-[10px] leading-snug text-zinc-500 dark:text-zinc-400">
                {t("speakingHubRandomTopicHint")}
              </span>
            </button>

            {hubData.continueSession ? (
              <Link
                href={hubData.continueSession.href}
                className="flex flex-col gap-1 rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-3 text-left shadow-sm transition hover:border-amber-300 dark:border-amber-900/50 dark:bg-amber-950/40"
              >
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-900 dark:text-amber-200">
                  <Play className="h-4 w-4" />
                  {t("speakingHubContinueSession")}
                </span>
                <span className="truncate text-xs font-medium text-amber-800 dark:text-amber-300">
                  {hubData.continueSession.label}
                </span>
              </Link>
            ) : (
              <div className="flex flex-col gap-1 rounded-xl border border-dashed border-sky-200/80 bg-white/40 px-3 py-3 dark:border-sky-500/20 dark:bg-zinc-950/20">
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
        </div>
      </section>

      <section className="relative overflow-hidden rounded-xl border border-zinc-200/80 bg-white p-4 shadow-sm dark:border-zinc-700 dark:bg-zinc-900/60 sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-100 dark:bg-sky-950/50">
              <Sparkles className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                {t("speakingHubMyTopics")}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {t("speakingHubMyTopicsHint")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAddingTopic(true)}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200"
          >
            <Plus className="h-3.5 w-3.5" />
            {t("newTopic")}
          </button>
        </div>

        {addingTopic ? (
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <input
              value={newTopicName}
              onChange={(e) => setNewTopicName(e.target.value)}
              placeholder={t("topicNamePlaceholder")}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleAddTopic();
                if (e.key === "Escape") setAddingTopic(false);
              }}
              className="h-10 min-w-[200px] flex-1 rounded-xl border border-sky-200/80 bg-white px-3 text-sm outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-200/60 dark:border-sky-500/30 dark:bg-zinc-950"
            />
            <button
              type="button"
              onClick={() => void handleAddTopic()}
              className="h-10 rounded-xl bg-sky-600 px-4 text-sm font-semibold text-white hover:bg-sky-700"
            >
              {t("add")}
            </button>
            <button
              type="button"
              onClick={() => {
                setAddingTopic(false);
                setNewTopicName("");
              }}
              className="h-10 rounded-xl border border-zinc-200 px-4 text-sm dark:border-zinc-600"
            >
              {t("cancel")}
            </button>
          </div>
        ) : null}

        <SpeakingHubTopicsCarousel
          t={t}
          refreshKey={topicsVersion}
          onDeleteTopic={(id) => void handleDeleteTopic(id)}
          onRenameTopic={(id, name) => void handleRenameTopic(id, name)}
        />
      </section>

      {hubData.recentRecordings.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {t("speakingHubRecordingHistory")}
          </h2>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {hubData.recentRecordings.map((row) => {
              const bandLabel = formatSpeakingHubBand(row.band);
              const when = formatSpeakingHubWhen(row.whenIso);
              const coverUrl = ieltsHubCoverFromPool(
                `speaking-recording|${row.href}|${row.whenIso}`,
                [],
              );
              return (
                <li key={`${row.href}|${row.whenIso}|${row.label}`}>
                  <Link
                    href={row.href}
                    className="group flex overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm transition hover:border-zinc-300 hover:shadow-md dark:border-zinc-700 dark:bg-zinc-900"
                  >
                    <div className="relative h-16 w-20 shrink-0 bg-zinc-100 dark:bg-zinc-800">
                      {coverUrl && coverHostAllowed(coverUrl) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={coverUrl}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      ) : null}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col justify-center px-3 py-2">
                      <span className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                        {row.label}
                      </span>
                      <span className="text-[10px] text-zinc-500">
                        {bandLabel
                          ? t("ieltsHubOverallBand").replace("{band}", bandLabel)
                          : null}
                        {when
                          ? ` · ${t("ieltsHubLastAttempt").replace("{when}", when)}`
                          : null}
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function SpeakingHubTopicsCarousel({
  t,
  refreshKey,
  onDeleteTopic,
  onRenameTopic,
}: {
  t: (key: TranslationKey) => string;
  refreshKey: number;
  onDeleteTopic: (id: string) => void;
  onRenameTopic: (id: string, name: string) => void;
}) {
  const [topics, setTopics] = useState<
    Array<{ id: string; name: string; count: number }>
  >([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      getTopics(),
      fetch("/api/ielts/question-counts").then((r) =>
        r.ok ? r.json() : {},
      ),
    ])
      .then(([topicList, counts]) => {
        if (cancelled) return;
        setTopics(
          topicList.map((topic) => ({
            id: topic.id,
            name: topic.name,
            count: (counts as Record<string, number>)?.[topic.id] ?? 0,
          })),
        );
      })
      .catch(() => {
        if (!cancelled) setTopics([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  if (loading) {
    return <p className="text-xs text-zinc-500">{t("loadingDots")}</p>;
  }

  if (topics.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-zinc-300 bg-zinc-50/50 py-6 text-center text-xs text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800/50 dark:text-zinc-400">
        {t("noTopicsYet")}
      </p>
    );
  }

  return (
    <ul className="flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {topics.map((topic) => (
        <li key={topic.id} className="shrink-0">
          <SpeakingHubTopicCard
            topic={topic}
            t={t}
            onDelete={() => onDeleteTopic(topic.id)}
            onRename={(name) => onRenameTopic(topic.id, name)}
          />
        </li>
      ))}
    </ul>
  );
}

function SpeakingHubTopicCard({
  topic,
  t,
  onDelete,
  onRename,
}: {
  topic: { id: string; name: string; count: number };
  t: (key: TranslationKey) => string;
  onDelete: () => void;
  onRename: (name: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(topic.name);

  function saveRename() {
    const trimmed = editName.trim();
    if (trimmed && trimmed !== topic.name) onRename(trimmed);
    setEditing(false);
    setEditName(topic.name);
  }

  const subtitle =
    topic.count === 1
      ? t("questionSingular")
      : t("questionPlural").replace("{n}", String(topic.count));

  if (editing) {
    return (
      <div className="flex w-[min(100%,200px)] flex-col gap-2 rounded-xl border border-sky-200 bg-white p-2.5 dark:border-sky-500/30 dark:bg-zinc-900 sm:w-[200px]">
        <input
          value={editName}
          onChange={(e) => setEditName(e.target.value)}
          onBlur={saveRename}
          onKeyDown={(e) => {
            if (e.key === "Enter") saveRename();
            if (e.key === "Escape") {
              setEditing(false);
              setEditName(topic.name);
            }
          }}
          autoFocus
          className="w-full rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-xs dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-100"
        />
        <p className="text-[10px] text-zinc-500">{subtitle}</p>
      </div>
    );
  }

  return (
    <div className="group relative w-[min(100%,200px)] sm:w-[200px]">
      <SpeakingCustomTopicCard
        href={`/ielts-speaking/${topic.id}`}
        title={topic.name}
        subtitle={subtitle}
        seed={`speaking-custom|${topic.id}`}
        badge={t("speakingHubMyTopics")}
      />
      <div className="absolute right-1.5 top-1.5 z-10 flex gap-0.5">
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setEditing(true);
            setEditName(topic.name);
          }}
          className="rounded-md bg-black/50 p-1 text-white/90 backdrop-blur-sm hover:bg-black/70"
          title={t("renameTopicTitle")}
          aria-label={t("ariaRenameTopic")}
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onDelete();
          }}
          className="rounded-md bg-black/50 p-1 text-white/90 backdrop-blur-sm hover:bg-red-600/90"
          title={t("deleteTopicTitle")}
          aria-label={t("ariaDeleteTopic")}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
