"use client";

import { MoreHorizontal, Pencil, Pin, Plus, Sparkles, Trash2 } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import type { TranslationKey } from "@/lib/i18n";
import type { FlashcardSet } from "@/lib/flashcard-storage";
import {
  FLASHCARD_ALL_SET_ID,
  isFlashcardAllSetId,
} from "@/lib/flashcard-all-set";
import { capitalizeDisplayLabel } from "@/lib/flashcard-display";
import {
  displaySetNameInTopicGroup,
  flashcardTopicLabel,
  groupSetsByTopic,
  isPinnedGroup,
  resolveSetTopic,
} from "@/lib/flashcard-set-topics";

type Props = {
  sets: FlashcardSet[];
  selectedSetId: string | null;
  totalCards: number;
  isAddingSet: boolean;
  newSetName: string;
  editingSetId: string | null;
  editingName: string;
  openMenuId: string | null;
  onSelectSet: (id: string) => void;
  onAddSet: () => void;
  onOrganizeAll: () => void;
  onNewSetNameChange: (v: string) => void;
  onConfirmAddSet: () => void;
  onCancelAddSet: () => void;
  onEditingNameChange: (v: string) => void;
  onSaveEditSet: () => void;
  onCancelEditSet: () => void;
  onStartEditSet: (set: FlashcardSet) => void;
  onTogglePin: (set: FlashcardSet) => void;
  onDeleteSet: (setId: string) => void;
  onOpenMenu: (setId: string | null) => void;
};

function SetRow({
  s,
  displayName,
  isActive,
  isEditing,
  editingName,
  openMenuId,
  t,
  onSelect,
  onEditingNameChange,
  onSaveEditSet,
  onCancelEditSet,
  onOpenMenu,
  onStartEditSet,
  onTogglePin,
  onDeleteSet,
}: {
  s: FlashcardSet & { topic: ReturnType<typeof resolveSetTopic> };
  displayName: string;
  isActive: boolean;
  isEditing: boolean;
  editingName: string;
  openMenuId: string | null;
  t: (k: TranslationKey) => string;
  onSelect: () => void;
  onEditingNameChange: (v: string) => void;
  onSaveEditSet: () => void;
  onCancelEditSet: () => void;
  onOpenMenu: (id: string | null) => void;
  onStartEditSet: () => void;
  onTogglePin: () => void;
  onDeleteSet: () => void;
}) {
  if (isEditing) {
    return (
      <li className="px-3 py-2">
        <input
          type="text"
          value={editingName}
          onChange={(e) => onEditingNameChange(e.target.value)}
          onBlur={onSaveEditSet}
          onKeyDown={(e) => {
            if (e.key === "Enter") onSaveEditSet();
            if (e.key === "Escape") onCancelEditSet();
          }}
          className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
          autoFocus
        />
      </li>
    );
  }

  return (
    <li className="group relative">
      <div
        className={`flex items-center ${
          isActive
            ? "border-l-2 border-l-zinc-900 bg-zinc-100 dark:border-l-zinc-100 dark:bg-zinc-800"
            : "border-l-2 border-l-transparent hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
        }`}
      >
        <button
          type="button"
          onClick={onSelect}
          className="min-w-0 flex-1 py-2 pl-3 pr-1 text-left"
        >
          <span
            className={`flex items-center gap-1.5 truncate text-sm ${
              isActive
                ? "font-semibold text-zinc-900 dark:text-zinc-100"
                : "font-medium text-zinc-700 dark:text-zinc-300"
            }`}
          >
            {s.pinned && (
              <Pin className="h-3 w-3 shrink-0 fill-current text-amber-500" />
            )}
            {displayName}
          </span>
          {(s.cardCount ?? 0) > 0 && (
            <span className="mt-0.5 block truncate text-[10px] text-zinc-400 dark:text-zinc-500">
              {t("flashcardSetMeta").replace("{cards}", String(s.cardCount ?? 0))}
            </span>
          )}
        </button>
        <div className="relative pr-1">
          <button
            type="button"
            onClick={() => onOpenMenu(openMenuId === s.id ? null : s.id)}
            className={`rounded p-1.5 transition-opacity ${
              openMenuId === s.id
                ? "opacity-100 text-zinc-700 dark:text-zinc-200"
                : "opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
            }`}
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
          {openMenuId === s.id && (
            <>
              <div
                className="fixed inset-0 z-10"
                onClick={() => onOpenMenu(null)}
              />
              <div className="absolute right-0 top-full z-20 mt-1 w-40 overflow-hidden rounded-lg border border-zinc-200 bg-white py-1 shadow-lg dark:border-zinc-700 dark:bg-zinc-800">
                <button
                  type="button"
                  onClick={() => {
                    onTogglePin();
                    onOpenMenu(null);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-700"
                >
                  <Pin
                    className={`h-3.5 w-3.5 ${s.pinned ? "fill-current text-amber-500" : ""}`}
                  />
                  {s.pinned ? t("unpinSetTitle") : t("pinSetTitle")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onStartEditSet();
                    onOpenMenu(null);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-700"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  {t("renameSetTitle")}
                </button>
                <div className="my-1 border-t border-zinc-100 dark:border-zinc-700" />
                <button
                  type="button"
                  onClick={() => {
                    onOpenMenu(null);
                    onDeleteSet();
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/20"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {t("deleteSetTitle")}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </li>
  );
}

export function FlashcardSetsSidebar(props: Props) {
  const { t } = useI18n();
  const setsWithTopic = props.sets.map((s) => ({
    ...s,
    topic: resolveSetTopic(s.name, s.topic ?? null),
  }));
  const groups = groupSetsByTopic(setsWithTopic);

  return (
    <aside className="flex w-full shrink-0 flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white sm:h-[calc(100vh-7rem)] sm:w-60 dark:border-zinc-800 dark:bg-zinc-900">
      <button
        type="button"
        onClick={props.onAddSet}
        className="flex w-full shrink-0 items-center justify-between border-b border-zinc-100 px-3 py-2.5 text-left text-zinc-500 hover:bg-zinc-50 hover:text-zinc-800 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-200"
      >
        <span className="text-sm font-medium">{t("addSetTitle")}</span>
        <Plus className="h-4 w-4" />
      </button>

      {props.sets.length >= 1 && props.totalCards >= 1 && (
        <button
          type="button"
          onClick={props.onOrganizeAll}
          className="flex w-full shrink-0 items-center gap-2 border-b border-zinc-100 px-3 py-2.5 text-left text-sm font-medium text-amber-800 hover:bg-amber-50/80 dark:border-zinc-800 dark:text-amber-200 dark:hover:bg-amber-950/30"
        >
          <Sparkles className="h-4 w-4 shrink-0" />
          Review all words
        </button>
      )}

      {props.isAddingSet && (
        <div className="border-b border-zinc-100 px-3 py-2 dark:border-zinc-800">
          <input
            type="text"
            value={props.newSetName}
            onChange={(e) => props.onNewSetNameChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") props.onConfirmAddSet();
              if (e.key === "Escape") props.onCancelAddSet();
            }}
            placeholder={t("newSet")}
            className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
            autoFocus
          />
          <p className="mt-1 text-[11px] text-zinc-400">
            {t("enterToSaveEscToCancel")}
          </p>
        </div>
      )}

      <ul className="flex-1 overflow-y-auto pb-1">
        {props.totalCards > 0 ? (
          <li>
            <p className="sticky top-0 z-[1] bg-white/95 px-3 pb-1 pt-2.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-400 backdrop-blur-sm dark:bg-zinc-900/95 dark:text-zinc-500">
              {t("flashcardAllSetsLabel")}
            </p>
            <ul>
              <li className="group relative">
                <button
                  type="button"
                  onClick={() => props.onSelectSet(FLASHCARD_ALL_SET_ID)}
                  className={`flex w-full items-center border-l-2 py-2 pl-3 pr-2 text-left ${
                    isFlashcardAllSetId(props.selectedSetId)
                      ? "border-l-zinc-900 bg-zinc-100 dark:border-l-zinc-100 dark:bg-zinc-800"
                      : "border-l-transparent hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
                  }`}
                >
                  <span
                    className={`min-w-0 flex-1 truncate text-sm ${
                      isFlashcardAllSetId(props.selectedSetId)
                        ? "font-semibold text-zinc-900 dark:text-zinc-100"
                        : "font-medium text-zinc-700 dark:text-zinc-300"
                    }`}
                  >
                    {t("flashcardAllSetsName")}
                  </span>
                  <span className="shrink-0 text-[10px] tabular-nums text-zinc-400 dark:text-zinc-500">
                    {props.totalCards}
                  </span>
                </button>
              </li>
            </ul>
          </li>
        ) : null}
        {groups.map((group, gi) => (
          <li key={`${group.topic}-${gi}`}>
            <p className="sticky top-0 z-[1] bg-white/95 px-3 pb-1 pt-2.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-400 backdrop-blur-sm dark:bg-zinc-900/95 dark:text-zinc-500">
              {isPinnedGroup(group, gi)
                ? t("flashcardTopicPinned")
                : flashcardTopicLabel(group.topic, t)}
            </p>
            <ul>
              {group.sets.map((s) => (
                <SetRow
                  key={s.id}
                  s={s}
                  displayName={
                    isPinnedGroup(group, gi)
                      ? capitalizeDisplayLabel(s.name)
                      : displaySetNameInTopicGroup(s.name, group.topic)
                  }
                  isActive={props.selectedSetId === s.id}
                  isEditing={props.editingSetId === s.id}
                  editingName={props.editingName}
                  openMenuId={props.openMenuId}
                  t={t}
                  onSelect={() => props.onSelectSet(s.id)}
                  onEditingNameChange={props.onEditingNameChange}
                  onSaveEditSet={props.onSaveEditSet}
                  onCancelEditSet={props.onCancelEditSet}
                  onOpenMenu={props.onOpenMenu}
                  onStartEditSet={() => props.onStartEditSet(s)}
                  onTogglePin={() => props.onTogglePin(s)}
                  onDeleteSet={() => {
                    if (confirm(t("confirmDeleteSet"))) props.onDeleteSet(s.id);
                  }}
                />
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </aside>
  );
}
