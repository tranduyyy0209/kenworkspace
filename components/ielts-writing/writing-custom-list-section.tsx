"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  FolderOpen,
  Globe,
  GlobeLock,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import type { TranslationKey } from "@/lib/i18n";
import {
  addWritingTopic,
  deleteWritingTopic,
  getWritingTopics,
  updateWritingTopic,
  type WritingTopic,
} from "@/lib/writing-custom-storage";
import { writingCustomPracticePath } from "@/lib/custom-writing-ids";
import { IeltsHubCustomTopicsSection } from "@/components/ielts/hub/IeltsHubCustomTopicsSection";
import { ieltsHubSkillTheme } from "@/lib/ielts-hub-skill-theme";

export function WritingCustomListSection() {
  const { t } = useI18n();
  const theme = ieltsHubSkillTheme("writing");
  const [topics, setTopics] = useState<WritingTopic[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");

  async function refresh() {
    try {
      const [topicList, countMap] = await Promise.all([
        getWritingTopics(),
        fetch("/api/writing/prompt-counts").then((r) => (r.ok ? r.json() : {})),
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

  async function handleRename(id: string, name: string) {
    const trimmed = name.trim();
    if (!trimmed) return;
    await updateWritingTopic(id, { name: trimmed });
    await refresh();
  }

  return (
    <IeltsHubCustomTopicsSection
      skill="writing"
      title={t("writingCustomTopicsTitle")}
      hint={t("writingCustomTopicsHint")}
      action={
        !adding ? (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className={`inline-flex shrink-0 items-center gap-1 rounded-xl bg-gradient-to-br px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:opacity-90 ${theme.iconBadge}`}
          >
            <Plus className="h-3.5 w-3.5" />
            {t("writingNewTopic")}
          </button>
        ) : undefined
      }
    >
      {adding ? (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={t("writingTopicNamePlaceholder")}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleAdd();
              if (e.key === "Escape") setAdding(false);
            }}
            className="h-10 min-w-[200px] flex-1 rounded-xl border border-zinc-200 bg-white px-3 text-sm outline-none focus:border-rose-300 focus:ring-2 focus:ring-rose-200/60 dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-rose-500/50"
          />
          <button
            type="button"
            onClick={() => void handleAdd()}
            className={`h-10 rounded-xl px-4 text-sm font-semibold text-white hover:opacity-90 bg-gradient-to-br ${theme.iconBadge}`}
          >
            {t("add")}
          </button>
          <button
            type="button"
            onClick={() => {
              setAdding(false);
              setNewName("");
            }}
            className="h-10 rounded-xl border border-zinc-200 px-4 text-sm dark:border-zinc-600"
          >
            {t("cancel")}
          </button>
        </div>
      ) : null}

      {!loading && topics.length === 0 && !adding ? (
        <p className="rounded-lg border border-dashed border-zinc-200 bg-zinc-50/50 py-6 text-center text-xs text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800/50 dark:text-zinc-400">
          {t("writingNoTopicsYet")}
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
              promptCount={counts[topic.id] ?? 0}
              onRename={(name) => void handleRename(topic.id, name)}
              onTogglePublic={() => void handleTogglePublic(topic)}
              onDelete={() => void handleDelete(topic.id)}
              t={t}
            />
          ))
        )}
      </ul>
    </IeltsHubCustomTopicsSection>
  );
}

function TopicFolder({
  topic,
  promptCount,
  onRename,
  onTogglePublic,
  onDelete,
  t,
}: {
  topic: WritingTopic;
  promptCount: number;
  onRename: (newName: string) => void;
  onTogglePublic: () => void;
  onDelete: () => void;
  t: (key: TranslationKey) => string;
}) {
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(topic.name);
  const theme = ieltsHubSkillTheme("writing");

  function saveRename() {
    const trimmed = editName.trim();
    if (trimmed && trimmed !== topic.name) onRename(trimmed);
    setEditing(false);
    setEditName(topic.name);
  }

  return (
    <li className="group flex items-center gap-2 rounded-xl border border-zinc-200/80 bg-white p-3 shadow-sm dark:border-zinc-700 dark:bg-zinc-900/60">
      <Link
        href={writingCustomPracticePath(topic.id)}
        className="flex min-w-0 flex-1 items-center gap-2.5 no-underline"
      >
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-white shadow-sm ${theme.iconBadge}`}
        >
          <FolderOpen className="h-4 w-4" />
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
            {promptCount === 1
              ? t("writingPromptCountSingular")
              : t("writingPromptCountPlural").replace("{n}", String(promptCount))}
          </p>
        </div>
      </Link>
      {!editing ? (
        <div className="flex shrink-0 gap-0.5 opacity-100 sm:opacity-0 sm:transition sm:group-hover:opacity-100">
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              onTogglePublic();
            }}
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
