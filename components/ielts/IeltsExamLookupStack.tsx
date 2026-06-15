"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { Check, CornerDownLeft, MessageSquareDot, X } from "lucide-react";
import { HighlightToolbar } from "@/components/ielts/HighlightToolbar";
import { LookupPanelHeader } from "@/components/lookup/lookup-panel-header";
import { shouldDismissSelectionLookup } from "@/components/lookup/selection-lookup-floating";
import { SelectionLookupStackShell } from "@/components/lookup/selection-lookup-stack-shell";
import { TranslationDetailContent } from "@/components/lookup/translation-detail-content";
import { useSelectionLookupPanel } from "@/components/lookup/use-selection-lookup-panel";
import { useI18n } from "@/components/i18n-provider";
import type { IeltsExamSelectionPendingAction } from "@/hooks/use-ielts-exam-selection";
import type { SelectionAnchor } from "@/lib/selection-anchor";

export type IeltsExamToolbarState = {
  anchor: SelectionAnchor;
  selectedText: string;
  selectedTextWords?: string;
  sentenceContext?: string | null;
  hasHighlightId: boolean;
};

type Props = {
  toolbar: IeltsExamToolbarState;
  dismissRootRef: RefObject<HTMLElement | null>;
  showHighlightButtons: boolean;
  onHighlight: () => void;
  onUnhighlight: () => void;
  onFlashcard: (word: string) => void;
  onClose: () => void;
  /** AI inline review for the current selection (opens {@link InlineReviewPopup} in parent). */
  onAiReview?: (text: string) => void;
  /** Called with the user-typed note text when the comment is saved. */
  onComment?: (comment: string) => void;
  /** If provided, shows a Replace button in the translate result to insert text into the editor. */
  onInsertText?: (text: string) => void;
  zIndex?: number;
  pendingAction?: IeltsExamSelectionPendingAction;
  onPendingActionHandled?: () => void;
  onPreserveSelection?: () => void;
};

export function IeltsExamLookupStack({
  toolbar,
  dismissRootRef,
  showHighlightButtons,
  onHighlight,
  onUnhighlight,
  onFlashcard,
  onClose,
  onAiReview,
  onComment,
  onInsertText,
  zIndex = 49,
  pendingAction = null,
  onPendingActionHandled,
  onPreserveSelection,
}: Props) {
  const { t } = useI18n();
  const stackRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [commentMode, setCommentMode] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [detailOpen, setDetailOpen] = useState(false);

  const selection = {
    text: toolbar.selectedText,
    sentenceContext: toolbar.sentenceContext,
  };
  const {
    lookupOpen,
    defineLoading,
    defineError,
    defineResult,
    defineExpanded,
    setDefineExpanded,
    translateLoading,
    translateError,
    translateResult,
    runDefine,
    runTranslate,
    resetLookup,
  } = useSelectionLookupPanel(selection);

  const lookupPositionKey = `${toolbar.selectedText}:${toolbar.anchor.x}:${toolbar.anchor.top}:${toolbar.anchor.bottom}`;
  const flashcardText = toolbar.selectedTextWords ?? toolbar.selectedText;

  const closeAll = useCallback(() => {
    resetLookup();
    setCommentMode(false);
    setCommentText("");
    setDetailOpen(false);
    window.getSelection()?.removeAllRanges();
    onClose();
  }, [onClose, resetLookup]);

  const openDefine = useCallback(
    (text: string) => {
      setDetailOpen(true);
      void runDefine(text);
    },
    [runDefine],
  );

  const openTranslate = useCallback(
    (text: string) => {
      setDetailOpen(true);
      void runTranslate(text, toolbar.sentenceContext);
    },
    [runTranslate, toolbar.sentenceContext],
  );

  useEffect(() => {
    if (pendingAction === "note") {
      setCommentMode(true);
      onPendingActionHandled?.();
    } else if (pendingAction === "explain") {
      const word = (toolbar.selectedTextWords ?? toolbar.selectedText).trim();
      if (word) {
        if (onAiReview) {
          onAiReview(word);
          onPendingActionHandled?.();
        } else {
          openDefine(word);
          onPendingActionHandled?.();
        }
      }
    }
  }, [
    onAiReview,
    onPendingActionHandled,
    openDefine,
    pendingAction,
    toolbar.selectedText,
    toolbar.selectedTextWords,
  ]);

  useEffect(() => {
    setCommentMode(false);
    setCommentText("");
    setDetailOpen(false);
  }, [lookupPositionKey]);

  const saveComment = useCallback(() => {
    if (!onComment) return;
    onComment(commentText.trim());
    setCommentMode(false);
    setCommentText("");
    window.getSelection()?.removeAllRanges();
    onClose();
  }, [onComment, commentText, onClose]);

  useEffect(() => {
    if (commentMode) {
      const t = setTimeout(() => textareaRef.current?.focus(), 50);
      return () => clearTimeout(t);
    }
  }, [commentMode]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (
        !shouldDismissSelectionLookup(
          e.target,
          stackRef.current,
          dismissRootRef.current,
        )
      ) {
        return;
      }
      closeAll();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeAll();
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && commentMode) {
        saveComment();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [closeAll, commentMode, dismissRootRef, saveComment]);

  return (
    <SelectionLookupStackShell
      stackRef={stackRef}
      anchor={toolbar.anchor}
      positionKey={lookupPositionKey}
      zIndex={zIndex}
      remeasureDeps={[
        lookupOpen,
        defineResult,
        translateResult,
        translateLoading,
        defineLoading,
        commentMode,
        detailOpen,
      ]}
    >
      {!commentMode ? (
        <HighlightToolbar
          embedded
          compact
          x={0}
          y={0}
          hasHighlightId={toolbar.hasHighlightId}
          selectedText={toolbar.selectedText}
          flashcardText={flashcardText}
          onHighlight={() => {
            onPreserveSelection?.();
            onHighlight();
          }}
          onUnhighlight={onUnhighlight}
          onSearch={(t) => openDefine(t)}
          onTranslate={(t) => openTranslate(t)}
          onFlashcard={(w) => {
            onFlashcard(w);
            closeAll();
          }}
          onReview={
            onAiReview
              ? (text) => {
                  onAiReview(text);
                  closeAll();
                }
              : undefined
          }
          onNote={onComment ? () => setCommentMode(true) : undefined}
          showHighlightButtons={showHighlightButtons}
        />
      ) : null}
      {!commentMode ? (
        <p className="hidden text-[10px] text-zinc-400 sm:block dark:text-zinc-500">
          {t("selectionShortcutsHint")}
        </p>
      ) : null}
      {commentMode ? (
        <div
          data-lookup-ui="toolbar"
          className="flex flex-col gap-2 rounded-lg border border-violet-200 bg-white p-2 shadow-lg dark:border-violet-700/50 dark:bg-zinc-800"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold text-violet-700 dark:text-violet-300">
            <MessageSquareDot className="h-3.5 w-3.5" />
            Note
            <span className="ml-auto text-[10px] font-normal text-zinc-400">
              Ctrl+Enter to save
            </span>
          </div>
          <textarea
            ref={textareaRef}
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                saveComment();
              }
            }}
            rows={3}
            placeholder="Write your note…"
            className="w-64 resize-none rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-2 text-xs text-zinc-800 outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-200/60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-violet-500"
          />
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => { setCommentMode(false); setCommentText(""); }}
              className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-700"
            >
              <X className="h-3 w-3" />
              Cancel
            </button>
            <button
              type="button"
              onClick={saveComment}
              className="flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-violet-700"
            >
              <Check className="h-3 w-3" />
              Save
            </button>
          </div>
        </div>
      ) : null}
      {!commentMode && detailOpen ? (
        <div
          data-lookup-ui="panel"
          className="flex w-[min(92vw,460px)] max-h-[min(70vh,480px)] flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
        >
          <LookupPanelHeader
            word={toolbar.selectedText}
            ipa={
              lookupOpen === "define"
                ? defineResult?.senses?.[0]?.ipaUs
                : translateResult?.ipaUs
            }
            partOfSpeech={
              lookupOpen === "define"
                ? defineResult?.senses?.[0]?.partOfSpeech
                : translateResult?.senses?.[0]?.partOfSpeech
            }
            meaning={
              lookupOpen === "define"
                ? defineResult?.senses?.[0]?.meaning
                : translateResult?.translation
            }
            loading={lookupOpen === "define" ? defineLoading : translateLoading}
            onClose={closeAll}
          />
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2">
            {lookupOpen === "define" ? (
              defineLoading ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">Loading…</p>
              ) : defineError ? (
                <p className="mt-2 text-xs text-red-600 dark:text-red-300">{defineError}</p>
              ) : defineResult?.senses?.length ? (
                <div className="mt-2 space-y-2">
                  {defineResult.senses
                    .slice(0, defineExpanded ? 6 : 3)
                    .map((s, idx) => (
                      <div
                        key={`${s.partOfSpeech}-${idx}`}
                        className="rounded-xl bg-zinc-50 px-3 py-2 text-xs text-zinc-800 dark:bg-zinc-800/60 dark:text-zinc-100"
                      >
                        <p className="font-semibold">
                          <span className="mr-1.5 inline-flex items-center rounded-full bg-zinc-900 px-2 py-0.5 font-mono text-[10px] font-bold text-white dark:bg-zinc-100 dark:text-zinc-900">
                            {s.partOfSpeech.toUpperCase()}
                          </span>
                          <span className="opacity-80">{s.level}</span>
                          <span className="ml-1.5 font-normal opacity-70">{s.ipaUs}</span>
                        </p>
                        <p className="mt-1 font-medium">{s.meaning}</p>
                        {s.examples?.[0] ? (
                          <p className="mt-1 text-zinc-600 dark:text-zinc-300">
                            &quot;{s.examples[0]}&quot;
                          </p>
                        ) : null}
                      </div>
                    ))}
                  {defineResult.senses.length > 3 ? (
                    <button
                      type="button"
                      className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => setDefineExpanded((v) => !v)}
                    >
                      {defineExpanded
                        ? "Show less"
                        : `Show more (${defineResult.senses.length})`}
                    </button>
                  ) : null}
                </div>
              ) : null
            ) : null}
            {lookupOpen === "translate" ? (
              translateLoading ? (
                <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">Translating…</p>
              ) : translateError ? (
                <p className="mt-2 text-xs text-red-600 dark:text-red-300">{translateError}</p>
              ) : translateResult ? (
                <>
                  {onInsertText && (translateResult.contextTranslation ?? translateResult.translation) && (
                    <div className="mb-2 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 dark:border-emerald-800/50 dark:bg-emerald-950/20">
                      <span className="min-w-0 flex-1 truncate text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                        {translateResult.contextTranslation ?? translateResult.translation}
                      </span>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          const suggestion = translateResult.contextTranslation ?? translateResult.translation;
                          onInsertText(suggestion);
                          closeAll();
                        }}
                        className="flex shrink-0 items-center gap-1 rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                      >
                        <CornerDownLeft className="h-3 w-3" />
                        Replace
                      </button>
                    </div>
                  )}
                  <TranslationDetailContent result={translateResult} omitPrimary />
                </>
              ) : null
            ) : null}
          </div>
        </div>
      ) : null}
    </SelectionLookupStackShell>
  );
}
