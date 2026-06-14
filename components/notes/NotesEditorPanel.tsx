"use client";

import dynamic from "next/dynamic";
import {
  ChevronLeft,
  FileDown,
  FileText,
  Loader2,
  PenLine,
  Plus,
  Share2,
} from "lucide-react";
import {
  canEdit,
  isOwner,
  isViewerOnly,
  type Note,
} from "@/lib/notes-page-types";
import type { TranslationKey } from "@/lib/i18n";

const RichTextEditor = dynamic(
  () => import("@/components/RichTextEditor").then((mod) => mod.RichTextEditor),
  { ssr: false },
);

export type NotesEditorPanelProps = {
  show: boolean;
  isNarrow: boolean;
  t: (key: TranslationKey) => string;
  notesCount: number;
  selectedNote: Note | null;
  isEditorReady: boolean;
  title: string;
  body: string;
  saving: boolean;
  orgBusy: boolean;
  pdfExportBusy: boolean;
  pdfBlobUrl: string | null;
  pdfBlobError: string | null;
  selectedId: string | null;
  onTitleChange: (v: string) => void;
  onBodyChange: (v: string) => void;
  onBackToList: () => void;
  onExportPdf: () => void | Promise<void>;
  onOpenShare: () => void | Promise<void>;
  onNewNote: () => void | Promise<void>;
};

export function NotesEditorPanel({
  show,
  isNarrow,
  t,
  notesCount,
  selectedNote,
  isEditorReady,
  title,
  body,
  saving,
  orgBusy,
  pdfExportBusy,
  pdfBlobUrl,
  pdfBlobError,
  selectedId,
  onTitleChange,
  onBodyChange,
  onBackToList,
  onExportPdf,
  onOpenShare,
  onNewNote,
}: NotesEditorPanelProps) {
  return (
    <main
      className={`flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-white dark:bg-zinc-950 ${
        !show ? "hidden md:flex" : ""
      } max-md:w-full`}
    >
      {selectedNote && isEditorReady ? (
        <>
          <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 px-3 py-2 dark:border-zinc-800 sm:px-5 sm:py-3">
            {isNarrow ? (
              <button
                type="button"
                onClick={() => onBackToList()}
                className="flex shrink-0 items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-2 text-sm text-zinc-700 hover:bg-zinc-100 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                aria-label={t("notesBackToList")}
              >
                <ChevronLeft className="h-5 w-5" />
                <span className="max-w-[5rem] truncate sm:max-w-none">
                  {t("notesBackToList")}
                </span>
              </button>
            ) : null}
            <span
              className="hidden shrink-0 text-zinc-400 dark:text-zinc-500 sm:flex"
              aria-hidden
            >
              <PenLine className="h-5 w-5" strokeWidth={1.75} />
            </span>
            <input
              type="text"
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              placeholder={t("titlePlaceholder")}
              disabled={!canEdit(selectedNote)}
              className="min-w-0 flex-1 bg-transparent text-base font-semibold tracking-tight text-zinc-900 outline-none placeholder:text-zinc-400 disabled:opacity-80 sm:text-lg dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
            {isViewerOnly(selectedNote) ? (
              <span className="shrink-0 rounded-full bg-zinc-200 px-2 py-0.5 text-xs font-medium text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200">
                {t("noteShareRoleViewer")}
              </span>
            ) : null}
            {saving && canEdit(selectedNote) ? (
              <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {t("saving")}
              </span>
            ) : null}
            {orgBusy && canEdit(selectedNote) ? (
              <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {t("notesOrgUpdating")}
              </span>
            ) : null}
            <div className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => void onExportPdf()}
                disabled={pdfExportBusy}
                className="flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 sm:px-3 sm:text-sm"
                title={t("noteExportPdf")}
              >
                {pdfExportBusy ? (
                  <Loader2
                    className="h-4 w-4 shrink-0 animate-spin"
                    aria-hidden
                  />
                ) : (
                  <FileDown className="h-4 w-4 shrink-0" strokeWidth={2} />
                )}
                <span className="max-w-[5.5rem] truncate sm:max-w-none">
                  {t("noteExportPdf")}
                </span>
              </button>
              {isOwner(selectedNote) ? (
                <button
                  type="button"
                  onClick={() => void onOpenShare()}
                  className="flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 sm:text-sm"
                >
                  <Share2 className="h-4 w-4" />
                  {t("noteShare")}
                </button>
              ) : null}
            </div>
          </div>
          {isViewerOnly(selectedNote) ? (
            <p className="border-b border-zinc-100 px-3 py-2 text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400 sm:px-5">
              {t("noteReadOnlyHint")}
            </p>
          ) : null}
          {selectedNote.noteType === "pdf" ? (
            <div className="min-h-0 flex-1 bg-zinc-100 dark:bg-zinc-950">
              {pdfBlobUrl ? (
                <iframe
                  key={selectedId}
                  src={pdfBlobUrl}
                  className="h-full w-full border-0"
                  title={selectedNote.title || "PDF"}
                />
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-zinc-500 dark:text-zinc-400">
                  {pdfBlobError
                    ? `${t("notesPdfUploadFailed")} (${pdfBlobError})`
                    : t("notesPdfUploading")}
                </div>
              )}
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-3 sm:px-5 sm:py-4">
              <RichTextEditor
                key={selectedId}
                value={body}
                onChange={onBodyChange}
                placeholder={t("bodyPlaceholder")}
                minHeightClassName="min-h-[min(45dvh,280px)] md:min-h-[260px]"
                readOnly={isViewerOnly(selectedNote)}
              />
            </div>
          )}
        </>
      ) : show ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-5 px-4 py-12">
          <span className="flex h-20 w-20 items-center justify-center rounded-2xl border border-zinc-200 bg-zinc-100 text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400">
            <FileText className="h-10 w-10" strokeWidth={1.5} />
          </span>
          <p className="max-w-xs text-center text-sm font-medium text-zinc-600 dark:text-zinc-300">
            {notesCount === 0
              ? t("createNoteToStart")
              : t("selectOrCreateNote")}
          </p>
          {notesCount > 0 ? (
            <button
              type="button"
              onClick={() => void onNewNote()}
              className="flex items-center gap-2 rounded-lg bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              <Plus className="h-4 w-4" strokeWidth={2.5} />
              {t("newNote")}
            </button>
          ) : null}
        </div>
      ) : null}
    </main>
  );
}
