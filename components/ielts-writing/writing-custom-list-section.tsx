"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { FolderOpen, Globe, GlobeLock, Pencil, Plus, Trash2 } from "lucide-react";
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
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          {t("writingCustomTopicsTitle")}
        </h2>
        {!adding ? (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <Plus className="h-3.5 w-3.5" />
            {t("writingNewTopic")}
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t("writingTopicNamePlaceholder")}
              className="h-8 w-full rounded-lg border border-zinc-300 bg-white px-2.5 text-xs outline-none focus:border-zinc-500 dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-100 sm:w-44"
            />
            <button
              type="button"
              onClick={() => void handleAdd()}
              className="h-8 rounded-lg bg-zinc-900 px-2.5 text-xs font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
            >
              {t("add")}
            </button>
            <button
              type="button"
              onClick={() => setAdding(false)}
              className="h-8 rounded-lg border border-zinc-200 px-2.5 text-xs dark:border-zinc-600"
            >
              {t("cancel")}
            </button>
          </div>
        )}
      </div>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        {t("writingCustomTopicsHint")}
      </p>
      {loading ? (
        <p className="text-xs text-zinc-500">{t("loadingDots")}</p>
      ) : topics.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50/50 py-6 text-center text-xs text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800/50 dark:text-zinc-400">
          {t("writingNoTopicsYet")}
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {topics.map((topic) => (
            <li
              key={topic.id}
              className="group flex items-center gap-2 rounded-xl border border-zinc-200 bg-white p-3 shadow-sm dark:border-zinc-700 dark:bg-zinc-900"
            >
              <Link
                href={writingCustomPracticePath(topic.id)}
                className="flex min-w-0 flex-1 items-center gap-2.5 no-underline"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-100 dark:bg-zinc-800">
                  <FolderOpen className="h-4 w-4 text-zinc-600 dark:text-zinc-400" />
                </span>
                <span className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  {topic.name}
                </span>
              </Link>
              <div className="flex shrink-0 gap-0.5 opacity-0 transition group-hover:opacity-100">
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
    </section>
  );
}
