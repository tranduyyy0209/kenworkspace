"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  addTopic,
  deleteTopic,
  getTopics,
  updateTopic,
  type Topic,
} from "@/lib/ielts-speaking-storage";
import { FolderOpen, Pencil, Plus, Trash2 } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import type { TranslationKey } from "@/lib/i18n";

export function SpeakingHubTopicsSection() {
  const { t } = useI18n();
  const [topics, setTopics] = useState<Topic[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [newTopicName, setNewTopicName] = useState("");
  const [adding, setAdding] = useState(false);
  const [loading, setLoading] = useState(true);

  async function refresh() {
    try {
      const [topicList, countMap] = await Promise.all([
        getTopics(),
        fetch("/api/ielts/question-counts").then((r) => (r.ok ? r.json() : {})),
      ]);
      setTopics(topicList);
      setCounts(countMap ?? {});
    } catch {
      setTopics([]);
      setCounts({});
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function handleAddTopic() {
    const name = newTopicName.trim();
    if (!name) return;
    try {
      await addTopic(name);
      setNewTopicName("");
      setAdding(false);
      await refresh();
    } catch {
      /* ignore */
    }
  }

  async function handleRenameTopic(id: string, name: string) {
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      await updateTopic(id, { name: trimmed });
      await refresh();
    } catch {
      /* ignore */
    }
  }

  async function handleDeleteTopic(id: string) {
    if (
      typeof window !== "undefined" &&
      window.confirm(t("confirmDeleteTopic"))
    ) {
      try {
        await deleteTopic(id);
        await refresh();
      } catch {
        /* ignore */
      }
    }
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          {t("speakingHubMyTopics")}
        </h2>
        {!adding ? (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <Plus className="h-3.5 w-3.5" />
            {t("newTopic")}
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              type="text"
              placeholder={t("topicNamePlaceholder")}
              value={newTopicName}
              onChange={(e) => setNewTopicName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleAddTopic();
                if (e.key === "Escape") setAdding(false);
              }}
              autoFocus
              className="h-8 w-full rounded-lg border border-zinc-300 bg-white px-2.5 text-xs text-zinc-900 outline-none focus:border-zinc-500 dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-100 sm:w-44"
            />
            <button
              type="button"
              onClick={() => void handleAddTopic()}
              disabled={!newTopicName.trim()}
              className="h-8 rounded-lg bg-zinc-900 px-2.5 text-xs font-medium text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900"
            >
              {t("add")}
            </button>
            <button
              type="button"
              onClick={() => {
                setAdding(false);
                setNewTopicName("");
              }}
              className="h-8 rounded-lg border border-zinc-200 px-2.5 text-xs text-zinc-600 dark:border-zinc-600 dark:text-zinc-400"
            >
              {t("cancel")}
            </button>
          </div>
        )}
      </div>

      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        {t("speakingHubMyTopicsHint")}
      </p>

      {!loading && topics.length === 0 && !adding ? (
        <p className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50/50 py-6 text-center text-xs text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800/50 dark:text-zinc-400">
          {t("noTopicsYet")}
        </p>
      ) : null}

      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {loading ? (
          <li className="text-xs text-zinc-500">{t("loadingDots")}</li>
        ) : (
          topics.map((topic) => (
            <TopicFolder
              key={topic.id}
              topic={topic}
              questionCount={counts[topic.id] ?? 0}
              onRename={(newName) => void handleRenameTopic(topic.id, newName)}
              onDelete={() => void handleDeleteTopic(topic.id)}
              t={t}
            />
          ))
        )}
      </ul>
    </section>
  );
}

function TopicFolder({
  topic,
  questionCount,
  onRename,
  onDelete,
  t,
}: {
  topic: Topic;
  questionCount: number;
  onRename: (newName: string) => void;
  onDelete: () => void;
  t: (key: TranslationKey) => string;
}) {
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(topic.name);

  function saveRename() {
    const trimmed = editName.trim();
    if (trimmed && trimmed !== topic.name) onRename(trimmed);
    setEditing(false);
    setEditName(topic.name);
  }

  return (
    <li className="group flex items-center gap-2 rounded-xl border border-zinc-200 bg-white p-3 shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
      <Link
        href={`/ielts-speaking/${topic.id}`}
        className="flex min-w-0 flex-1 items-center gap-2.5 no-underline"
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-100 dark:bg-zinc-800">
          <FolderOpen className="h-4 w-4 text-zinc-600 dark:text-zinc-400" />
        </span>
        <div className="min-w-0 flex-1">
          {editing ? (
            <input
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              onBlur={saveRename}
              onKeyDown={(e) => {
                if (e.key === "Enter") saveRename();
                if (e.key === "Escape") setEditing(false);
              }}
              autoFocus
              className="w-full rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
              onClick={(e) => e.preventDefault()}
            />
          ) : (
            <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
              {topic.name}
            </p>
          )}
          <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
            {questionCount === 1
              ? t("questionSingular")
              : t("questionPlural").replace("{n}", String(questionCount))}
          </p>
        </div>
      </Link>
      {!editing ? (
        <div className="flex shrink-0 gap-0.5 opacity-0 transition group-hover:opacity-100">
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              setEditing(true);
              setEditName(topic.name);
            }}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800"
            title={t("renameTopicTitle")}
            aria-label={t("ariaRenameTopic")}
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              onDelete();
            }}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950"
            title={t("deleteTopicTitle")}
            aria-label={t("ariaDeleteTopic")}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}
    </li>
  );
}
