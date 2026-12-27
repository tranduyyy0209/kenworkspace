"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import type { IeltsHubSkill } from "@/lib/ielts-hub-types";
import { ieltsHubSkillTheme } from "@/lib/ielts-hub-skill-theme";
import { ieltsHubCoverGradient } from "@/lib/ielts-hub-cover";
import { customTopicCovers, coverHostAllowed } from "@/lib/ielts-hub-cover-images";
import { useI18n } from "@/components/i18n-provider";

type HubTopic = { id: string; name: string; subtitle: string; href: string };

const ICON_BUTTON =
  "rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200";

/** "My topics" row, shared by Speaking and Writing. */
export function IeltsHubTopics({
  skill,
  title,
  addLabel,
  placeholder,
  emptyLabel,
  topics,
  loading,
  onAdd,
  onRename,
  onDelete,
  extraAction,
}: {
  skill: IeltsHubSkill;
  title: string;
  addLabel: string;
  placeholder: string;
  emptyLabel: string;
  topics: HubTopic[];
  loading: boolean;
  onAdd: (name: string) => Promise<void>;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  extraAction?: (id: string, className: string) => ReactNode;
}) {
  const { t } = useI18n();
  const theme = ieltsHubSkillTheme(skill);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const covers = customTopicCovers(topics.map((topic) => topic.id));

  function closeForm() {
    setAdding(false);
    setNewName("");
  }

  async function submit() {
    const name = newName.trim();
    if (!name) return;
    try {
      await onAdd(name);
      closeForm();
    } catch {
      /* keep the form open so the name is not lost */
    }
  }

  return (
    <section>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
          {title}
        </h2>
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          <Plus className="h-3.5 w-3.5" />
          {addLabel}
        </button>
      </div>

      {adding ? (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={placeholder}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter") void submit();
              if (e.key === "Escape") closeForm();
            }}
            className={`h-9 min-w-[200px] flex-1 rounded-xl border border-zinc-200 bg-white px-3 text-sm outline-none dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-100 ${theme.searchFocus}`}
          />
          <button
            type="button"
            onClick={() => void submit()}
            className={`h-9 rounded-xl bg-gradient-to-br px-4 text-sm font-semibold text-white hover:opacity-90 ${theme.iconBadge}`}
          >
            {t("add")}
          </button>
          <button
            type="button"
            onClick={closeForm}
            className="h-9 rounded-xl border border-zinc-200 px-4 text-sm dark:border-zinc-600"
          >
            {t("cancel")}
          </button>
        </div>
      ) : null}

      {loading ? (
        <p className="text-xs text-zinc-500">{t("loadingDots")}</p>
      ) : topics.length === 0 ? (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">{emptyLabel}</p>
      ) : (
        <ul className="flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {topics.map((topic) => (
            <li key={topic.id} className="w-64 shrink-0">
              <TopicCard
                topic={topic}
                coverUrl={covers.get(topic.id)}
                onRename={(name) => onRename(topic.id, name)}
                onDelete={() => onDelete(topic.id)}
                extraAction={extraAction?.(topic.id, ICON_BUTTON)}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function TopicCard({
  topic,
  coverUrl,
  onRename,
  onDelete,
  extraAction,
}: {
  topic: HubTopic;
  coverUrl?: string;
  onRename: (name: string) => void;
  onDelete: () => void;
  extraAction?: ReactNode;
}) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(topic.name);

  function saveRename() {
    const trimmed = editName.trim();
    if (trimmed && trimmed !== topic.name) onRename(trimmed);
    setEditing(false);
  }

  return (
    <div className="flex h-14 items-center overflow-hidden rounded-xl border border-zinc-200 bg-white pr-1.5 shadow-sm transition hover:border-zinc-300 hover:shadow-md dark:border-zinc-700 dark:bg-zinc-900 dark:hover:border-zinc-600">
      {editing ? (
        <input
          value={editName}
          onChange={(e) => setEditName(e.target.value)}
          onBlur={saveRename}
          onKeyDown={(e) => {
            if (e.key === "Enter") saveRename();
            if (e.key === "Escape") setEditing(false);
          }}
          autoFocus
          className="mx-2 w-full rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-xs dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-100"
        />
      ) : (
        <>
          <Link
            href={topic.href}
            className="flex min-w-0 flex-1 items-center gap-2.5"
          >
            <span
              className={`h-14 w-16 shrink-0 bg-gradient-to-br ${ieltsHubCoverGradient(topic.id)}`}
            >
              {coverUrl && coverHostAllowed(coverUrl) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={coverUrl}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : null}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {topic.name}
              </span>
              <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                {topic.subtitle}
              </span>
            </span>
          </Link>
          <div className="flex shrink-0">
            {extraAction}
            <button
              type="button"
              onClick={() => {
                setEditName(topic.name);
                setEditing(true);
              }}
              className={ICON_BUTTON}
              title={t("renameTopicTitle")}
              aria-label={t("ariaRenameTopic")}
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onDelete}
              className="rounded-md p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10"
              title={t("deleteTopicTitle")}
              aria-label={t("ariaDeleteTopic")}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
