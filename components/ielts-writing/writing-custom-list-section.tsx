"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  FolderOpen,
  Globe,
  GlobeLock,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import {
  addWritingTopic,
  deleteWritingTopic,
  getWritingTopics,
  updateWritingTopic,
  type WritingTopic,
} from "@/lib/writing-custom-storage";
import { writingCustomPracticePath } from "@/lib/custom-writing-ids";

export function WritingCustomListSection() {
  const { t } = useI18n();
  const [topics, setTopics] = useState<WritingTopic[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");

  async function refresh() {
    try {
      setTopics(await getWritingTopics());
    } catch {
      setTopics([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function handleAdd() {
    const name = newName.trim();
    if (!name) return;
    await addWritingTopic(name);
    setNewName("");
    setAdding(false);
    await refresh();
  }

  async function handleTogglePublic(topic: WritingTopic) {
    await updateWritingTopic(topic.id, { isPublic: !topic.isPublic });
    await refresh();
  }

  async function handleDelete(id: string) {
    if (
      typeof window !== "undefined" &&
      !window.confirm(t("confirmDeleteTopic"))
    ) {
      return;
    }
    await deleteWritingTopic(id);
    await refresh();
  }

  return (
    <section className="relative overflow-hidden rounded-xl border border-rose-200/70 bg-gradient-to-br from-rose-50 via-white to-orange-50/80 p-4 shadow-sm dark:border-rose-500/20 dark:from-rose-950/40 dark:via-zinc-900 dark:to-orange-950/20 sm:p-5">
      <div
        className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full bg-rose-400/10 blur-2xl dark:bg-rose-500/15"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -bottom-10 left-1/3 h-24 w-24 rounded-full bg-orange-300/10 blur-2xl dark:bg-orange-500/10"
        aria-hidden
      />

      <div className="relative flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-rose-600 text-white shadow-md shadow-rose-500/25">
              <Sparkles className="h-4 w-4" aria-hidden />
            </span>
            <h2 className="text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
              {t("writingCustomTopicsTitle")}
            </h2>
          </div>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
            {t("writingCustomTopicsHint")}
          </p>
        </div>

        {!adding ? (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-rose-600/20 transition hover:bg-rose-700 dark:bg-rose-500 dark:hover:bg-rose-400"
          >
            <Plus className="h-4 w-4" aria-hidden />
            {t("writingNewTopic")}
          </button>
        ) : (
          <div className="flex w-full shrink-0 flex-col gap-2 sm:w-auto sm:min-w-[240px]">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t("writingTopicNamePlaceholder")}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleAdd();
                if (e.key === "Escape") setAdding(false);
              }}
              className="h-10 w-full rounded-xl border border-rose-200/80 bg-white/90 px-3 text-sm outline-none ring-rose-400/30 focus:border-rose-400 focus:ring-2 dark:border-rose-500/30 dark:bg-zinc-950/80 dark:text-zinc-100"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleAdd()}
                className="flex-1 rounded-xl bg-rose-600 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-700 dark:bg-rose-500"
              >
                {t("add")}
              </button>
              <button
                type="button"
                onClick={() => setAdding(false)}
                className="rounded-xl border border-zinc-200 bg-white/80 px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-900"
              >
                {t("cancel")}
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="relative mt-4">
        {loading ? (
          <p className="text-xs text-zinc-500">{t("loadingDots")}</p>
        ) : topics.length === 0 ? (
          <p className="rounded-lg border border-dashed border-rose-200/80 bg-white/50 py-5 text-center text-xs text-zinc-500 dark:border-rose-500/20 dark:bg-zinc-950/30 dark:text-zinc-400">
            {t("writingNoTopicsYet")}
          </p>
        ) : (
          <ul className="flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {topics.map((topic) => (
              <li
                key={topic.id}
                className="group flex w-[min(100%,220px)] shrink-0 items-center gap-2 rounded-xl border border-white/80 bg-white/90 p-2.5 shadow-sm backdrop-blur-sm dark:border-zinc-700/80 dark:bg-zinc-900/90"
              >
                <Link
                  href={writingCustomPracticePath(topic.id)}
                  className="flex min-w-0 flex-1 items-center gap-2 no-underline"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-100 dark:bg-rose-950/50">
                    <FolderOpen className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                  </span>
                  <span className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {topic.name}
                  </span>
                </Link>
                <div className="flex shrink-0 gap-0.5 opacity-100 sm:opacity-0 sm:transition sm:group-hover:opacity-100">
                  <button
                    type="button"
                    onClick={() => void handleTogglePublic(topic)}
                    className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    title={
                      topic.isPublic
                        ? t("speakingSharePublicOn")
                        : t("speakingSharePublicOff")
                    }
                  >
                    {topic.isPublic ? (
                      <Globe className="h-3.5 w-3.5" />
                    ) : (
                      <GlobeLock className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <Link
                    href={writingCustomPracticePath(topic.id)}
                    className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    title={t("writingCustomOpenPractice")}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleDelete(topic.id)}
                    className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
