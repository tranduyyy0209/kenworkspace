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
    <section>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          {t("writingCustomTopicsTitle")}
        </h2>
        {!adding ? (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm font-medium dark:border-zinc-700 dark:bg-zinc-800"
          >
            <Plus className="h-4 w-4" />
            {t("writingNewTopic")}
          </button>
        ) : (
          <div className="flex gap-2">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t("writingTopicNamePlaceholder")}
              className="h-9 rounded-lg border border-zinc-300 px-3 text-sm dark:border-zinc-600 dark:bg-zinc-950"
            />
            <button
              type="button"
              onClick={() => void handleAdd()}
              className="h-9 rounded-lg bg-zinc-900 px-3 text-sm text-white dark:bg-zinc-100 dark:text-zinc-900"
            >
              {t("add")}
            </button>
            <button
              type="button"
              onClick={() => setAdding(false)}
              className="h-9 rounded-lg border px-3 text-sm dark:border-zinc-600"
            >
              {t("cancel")}
            </button>
          </div>
        )}
      </div>
      <p className="mb-4 text-sm text-zinc-600 dark:text-zinc-400">
        {t("writingCustomTopicsHint")}
      </p>
      {loading ? (
        <p className="text-sm text-zinc-500">{t("loadingDots")}</p>
      ) : topics.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-300 py-8 text-center text-sm text-zinc-500 dark:border-zinc-700">
          {t("writingNoTopicsYet")}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {topics.map((topic) => (
            <li
              key={topic.id}
              className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900"
            >
              <Link
                href={writingCustomPracticePath(topic.id)}
                className="flex min-w-0 flex-1 items-center gap-3 no-underline"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-zinc-100 dark:bg-zinc-800">
                  <FolderOpen className="h-5 w-5 text-zinc-600 dark:text-zinc-400" />
                </span>
                <span className="font-medium text-zinc-900 dark:text-zinc-100">
                  {topic.name}
                </span>
              </Link>
              <button
                type="button"
                onClick={() => void handleTogglePublic(topic)}
                className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                title={
                  topic.isPublic
                    ? t("speakingSharePublicOn")
                    : t("speakingSharePublicOff")
                }
              >
                {topic.isPublic ? (
                  <Globe className="h-4 w-4" />
                ) : (
                  <GlobeLock className="h-4 w-4" />
                )}
              </button>
              <Link
                href={writingCustomPracticePath(topic.id)}
                className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                title={t("writingCustomOpenPractice")}
              >
                <Pencil className="h-4 w-4" />
              </Link>
              <button
                type="button"
                onClick={() => void handleDelete(topic.id)}
                className="rounded-lg p-2 text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
