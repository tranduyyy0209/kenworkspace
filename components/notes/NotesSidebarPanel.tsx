"use client";

import {
  ChevronLeft,
  Plus,
  Settings2,
  Sparkles,
  StickyNote,
} from "lucide-react";
import { NotesFolderTreeNav, type NotesTreeNote } from "@/components/notes/NotesFolderTreeNav";
import type { NoteFolderRow } from "@/lib/note-folder-tree";
import type { TranslationKey } from "@/lib/i18n";
import type { ReactNode } from "react";

export type NotesSidebarPanelProps = {
  show: boolean;
  isNarrow: boolean;
  t: (key: TranslationKey) => string;
  notes: NotesTreeNote[];
  noteFolders: NoteFolderRow[];
  renderCompactNoteRow: (note: NotesTreeNote, depthPadPx: number) => ReactNode;
  listFolderFilter: "all" | string;
  onTreeSelectFilter: (id: "all" | string) => void;
  expandedFolderIds: Set<string>;
  toggleFolderExpand: (id: string) => void;
  orgBusy: boolean;
  shareBusy: boolean;
  shareFolderBusy: boolean;
  onNewFolder: () => void;
  onOpenFolderManager: () => void;
  onCollapseSidebar: () => void;
  onShareFolder: (fd: NoteFolderRow) => void;
  onNewNoteInFolder: (fid: string) => void;
  onUploadPdfInFolder: (fid: string) => void;
  createSubfolderQuick: (parentId: string, name: string) => Promise<boolean>;
  moveFolderToParent: (fid: string, newParent: string | null) => void | Promise<void>;
  onDeleteFolder: (fd: NoteFolderRow) => void;
};

export function NotesSidebarPanel({
  show,
  isNarrow,
  t,
  notes,
  noteFolders,
  renderCompactNoteRow,
  listFolderFilter,
  onTreeSelectFilter,
  expandedFolderIds,
  toggleFolderExpand,
  orgBusy,
  shareBusy,
  shareFolderBusy,
  onNewFolder,
  onOpenFolderManager,
  onCollapseSidebar,
  onShareFolder,
  onNewNoteInFolder,
  onUploadPdfInFolder,
  createSubfolderQuick,
  moveFolderToParent,
  onDeleteFolder,
}: NotesSidebarPanelProps) {
  return (
      <aside
        className={`flex min-h-0 shrink-0 flex-col overflow-hidden border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-950 md:border-r ${
          show
            ? "w-full flex-1 border-r md:w-80 md:max-h-none md:flex-none"
            : "hidden"
        } max-md:min-h-0 max-md:flex-1`}
      >
        <header className="flex shrink-0 items-center gap-3 border-b border-zinc-200 px-3 py-2.5 dark:border-zinc-800">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
              <StickyNote className="h-4 w-4" strokeWidth={2.25} />
            </span>
            <h1 className="min-w-0 truncate text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 sm:text-lg">
              {t("notes")}
            </h1>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <div className="flex items-stretch overflow-hidden rounded-lg border border-zinc-200/90 bg-zinc-50/90 shadow-sm dark:border-zinc-600 dark:bg-zinc-900/55">
              <button
                type="button"
                onClick={() => {
                  onNewFolder();
                }}
                disabled={orgBusy}
                className="flex h-9 w-10 shrink-0 items-center justify-center text-zinc-600 hover:bg-zinc-100 disabled:opacity-60 dark:text-zinc-300 dark:hover:bg-zinc-800/80"
                title={t("notesNewFolderTitle")}
                aria-label={t("notesNewFolderTitle")}
                aria-haspopup="dialog"
              >
                <Plus className="h-4 w-4" strokeWidth={2.5} />
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenFolderManager();
                }}
                disabled={orgBusy}
                className="flex h-9 w-10 shrink-0 items-center justify-center border-l border-zinc-200/80 text-zinc-600 hover:bg-zinc-100 disabled:opacity-60 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800/80"
                title={t("notesFolderManageAria")}
                aria-label={t("notesFolderManageAria")}
              >
                <Settings2 className="h-4 w-4" strokeWidth={2} />
              </button>
            </div>
          </div>
          {!isNarrow ? (
            <button
              type="button"
              onClick={() => onCollapseSidebar()}
              className="shrink-0 rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              aria-label={t("notesSidebarCollapse")}
              title={t("notesSidebarCollapse")}
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          ) : null}
        </header>
        <div className="flex min-h-0 flex-1 flex-col">
          <NotesFolderTreeNav
            folders={noteFolders}
            notes={notes}
            renderCompactNoteRow={renderCompactNoteRow}
            selectedFilter={listFolderFilter}
            onSelectFilter={onTreeSelectFilter}
            expandedIds={expandedFolderIds}
            onToggleExpand={toggleFolderExpand}
            canOrganize
            onShareFolder={(fd) => {
              if (shareBusy || shareFolderBusy) return;
              onShareFolder(fd);
            }}
            onNewNoteInFolder={(fid) => onNewNoteInFolder(fid)}
            onUploadPdfInFolder={(fid) => onUploadPdfInFolder(fid)}
            onCreateSubfolderQuick={createSubfolderQuick}
            onFolderMoved={(fid, newParent) => {
              void moveFolderToParent(fid, newParent);
            }}
            onDeleteFolder={(fd) => onDeleteFolder(fd)}
            disabled={orgBusy}
            labels={{
              navAriaLabel: t("notes"),
              expandFolder: t("notesFolderExpandAria"),
              folderPlusMenuAria: t("notesFolderPlusMenuAria"),
              folderMenuSubfolder: t("notesFolderMenuSubfolder"),
              folderMenuNote: t("notesFolderMenuNote"),
              folderMenuPdf: t("notesFolderMenuPdf"),
              quickSubfolderHeading: t("notesFolderQuickSubfolderHeading"),
              folderNamePlaceholder: t("notesNewFolderPlaceholder"),
              folderDelete: t("notesFolderDelete"),
              add: t("notesFolderAdd"),
              cancel: t("cancel"),
              dropToTopLevel: t("notesDropToTopLevel"),
              dragFolder: t("notesDragHandle"),
            }}
            emptyTreeFooter={
              notes.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-3 py-8 text-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-200 bg-zinc-100 text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400">
                    <Sparkles className="h-6 w-6" strokeWidth={1.75} />
                  </span>
                  <p className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                    {t("noNotesYet")}
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {t("clickNewNoteToStart")}
                  </p>
                </div>
              ) : null
            }
          />
        </div>
      </aside>
  );
}
