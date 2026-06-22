"use client";

import { MessageSquareDot, Plus } from "lucide-react";
import type { RefObject } from "react";
import type { Highlight } from "@/components/ielts";
import type { RichTextEditorHandle } from "@/components/RichTextEditor";
import type { TranslationKey } from "@/lib/i18n";
import { writingSelectionLookupShortcutHint } from "@/lib/writing-selection-lookup-shortcut";
import { ieltsSelectionNoteShortcutHint } from "@/lib/ielts-selection-note-shortcut";

type Props = {
  notes: Highlight[];
  editorRef: RefObject<RichTextEditorHandle | null>;
  /** TipTap plain text — keep in sync with essay editor content. */
  plainText?: string;
  readOnly?: boolean;
  onAddNote: () => void;
  onEditNote: (id: string, comment: string) => void;
  onDeleteNote: (id: string) => void;
  selectHint?: string;
  t: (key: TranslationKey) => string;
};

function excerpt(note: Highlight, plain: string): string {
  const fromSnippet = note.snippet?.trim();
  const slice = (fromSnippet || plain.slice(note.start, note.end)).trim();
  if (!slice) return "…";
  return slice.length > 72 ? `${slice.slice(0, 72)}…` : slice;
}

export function WritingEssayNotesPanel({
  notes,
  editorRef,
  plainText = "",
  readOnly = false,
  onAddNote,
  onEditNote,
  onDeleteNote,
  selectHint,
  t,
}: Props) {
  const plain = plainText || editorRef.current?.getPlainText() || "";
  const lookupShortcut = writingSelectionLookupShortcutHint();
  const noteShortcut = ieltsSelectionNoteShortcutHint();

  const handleAdd = () => {
    const sel = editorRef.current?.getSelectionForLookup();
    if (!sel) {
      window.alert(selectHint ?? t("writingSelectTextForNote"));
      return;
    }
    onAddNote();
  };

  return (
    <div className="mt-3 rounded-xl border border-violet-200/80 bg-violet-50/40 dark:border-violet-900/50 dark:bg-violet-950/20">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-violet-200/60 px-3 py-2 dark:border-violet-900/40">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-violet-800 dark:text-violet-200">
          <MessageSquareDot className="h-3.5 w-3.5" aria-hidden />
          {t("writingEssayNotesTitle")}
          <span className="font-normal text-violet-600/80 dark:text-violet-300/80">
            ({notes.length})
          </span>
        </div>
        {!readOnly ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] text-violet-700/70 dark:text-violet-300/60">
              {t("writingEssayNotesLookupShortcut").replace("{shortcut}", lookupShortcut)}
              {" · "}
              {t("writingEssayNotesNoteShortcut").replace("{shortcut}", noteShortcut)}
            </span>
            <button
              type="button"
              onClick={handleAdd}
              className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-violet-700"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
              {t("writingAddNote")}
            </button>
          </div>
        ) : null}
      </div>

      {notes.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[280px] text-left text-xs">
            <thead>
              <tr className="border-b border-violet-200/50 text-[10px] uppercase tracking-wide text-violet-700/70 dark:border-violet-900/40 dark:text-violet-300/70">
                <th className="px-3 py-1.5 font-semibold">{t("writingEssayNotesExcerpt")}</th>
                <th className="px-3 py-1.5 font-semibold">{t("writingEssayNotesComment")}</th>
                {!readOnly ? (
                  <th className="px-2 py-1.5 font-semibold" aria-label="Actions" />
                ) : null}
              </tr>
            </thead>
            <tbody>
              {notes.map((note) => (
                <tr
                  key={note.id}
                  className="border-b border-violet-100/80 last:border-0 dark:border-violet-900/30"
                >
                  <td className="max-w-[9rem] px-3 py-2 align-top font-medium text-violet-950 dark:text-violet-100 sm:max-w-[12rem]">
                    <span className="rounded bg-violet-200/50 px-1 py-0.5 dark:bg-violet-900/40">
                      {excerpt(note, plain)}
                    </span>
                  </td>
                  <td className="px-3 py-2 align-top text-zinc-700 dark:text-zinc-300">
                    {note.comment?.trim() || (
                      <span className="italic text-zinc-400">—</span>
                    )}
                  </td>
                  {!readOnly ? (
                    <td className="whitespace-nowrap px-2 py-2 align-top">
                      <button
                        type="button"
                        onClick={() => onEditNote(note.id, note.comment ?? "")}
                        className="text-violet-700 hover:underline dark:text-violet-300"
                      >
                        {t("writingEssayNotesEdit")}
                      </button>
                      <span className="mx-1 text-zinc-300 dark:text-zinc-600">·</span>
                      <button
                        type="button"
                        onClick={() => onDeleteNote(note.id)}
                        className="text-rose-600 hover:underline dark:text-rose-400"
                      >
                        {t("writingEssayNotesDelete")}
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
