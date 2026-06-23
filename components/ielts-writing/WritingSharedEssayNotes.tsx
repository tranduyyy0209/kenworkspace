"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import dynamic from "next/dynamic";
import {
  AddFlashcardModal,
  HighlightableSegment,
  IeltsExamLookupStack,
  useHighlights,
  type IeltsExamToolbarState,
} from "@/components/ielts";
import { WritingTask1SplitLayout } from "@/components/ielts-writing/WritingTask1SplitLayout";
import { CommentEditPopover } from "@/components/ielts/CommentEditPopover";
import {
  InlineReviewPopup,
  type InlineReviewContextType,
} from "@/components/ielts/InlineReviewPopup";
import type { RichTextEditorHandle } from "@/components/RichTextEditor";
import {
  essayPlainTextFromHtml,
  WRITING_ESSAY_SEGMENT_IDS,
} from "@/lib/ielts-writing-feedback";
import { useI18n } from "@/components/i18n-provider";
import { useEssayToolbarKeyboard } from "@/hooks/use-essay-toolbar-keyboard";
import type { IeltsExamSelectionPendingAction } from "@/hooks/use-ielts-exam-selection";

const RichTextEditor = dynamic(
  () => import("@/components/RichTextEditor").then((m) => m.RichTextEditor),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-[200px] animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-800" />
    ),
  },
);

type PromptBlock = {
  segmentId: string;
  text: string;
};

type Props = {
  contentRef: RefObject<HTMLDivElement | null>;
  task1Html: string;
  task2Html: string;
  onTask1HtmlChange: (html: string) => void;
  onTask2HtmlChange: (html: string) => void;
  task1Prompt: PromptBlock;
  task2Prompt: PromptBlock;
  task1ImageUrl?: string | null;
  task1ImageAlt?: string;
  task1Label: string;
  task2Label: string;
  task1Placeholder: string;
  task2Placeholder: string;
};

/** Essay editors + shared note marks (requires HighlightsContext from SpeakingCamReviewLayer). */
export function WritingSharedEssayNotes({
  contentRef,
  task1Html,
  task2Html,
  onTask1HtmlChange,
  onTask2HtmlChange,
  task1Prompt,
  task2Prompt,
  task1ImageUrl,
  task1ImageAlt = "",
  task1Label,
  task2Label,
  task1Placeholder,
  task2Placeholder,
}: Props) {
  const { t } = useI18n();
  const { highlights, addHighlight, removeHighlight, updateHighlightComment } =
    useHighlights();
  const task1EditorRef = useRef<RichTextEditorHandle>(null);
  const task2EditorRef = useRef<RichTextEditorHandle>(null);

  const task1EssayNotes = useMemo(
    () =>
      highlights.filter(
        (h) =>
          h.segmentId === WRITING_ESSAY_SEGMENT_IDS.task1 &&
          h.type === "comment",
      ),
    [highlights],
  );
  const task2EssayNotes = useMemo(
    () =>
      highlights.filter(
        (h) =>
          h.segmentId === WRITING_ESSAY_SEGMENT_IDS.task2 &&
          h.type === "comment",
      ),
    [highlights],
  );

  const [essayToolbar, setEssayToolbar] = useState<
    (IeltsExamToolbarState & {
      task: 1 | 2;
      segmentId: string;
      start: number;
      end: number;
      docFrom?: number;
      docTo?: number;
      highlightId?: string;
    }) | null
  >(null);
  const [essayPendingAction, setEssayPendingAction] =
    useState<IeltsExamSelectionPendingAction>(null);
  const [inlineReview, setInlineReview] = useState<{
    id: string;
    comment: string;
    x: number;
    y: number;
  } | null>(null);
  const [directNoteAdd, setDirectNoteAdd] = useState<{
    task: 1 | 2; segmentId: string; start: number; end: number;
    selectedText: string; docFrom?: number; docTo?: number; x: number; y: number;
  } | null>(null);
  const [aiReview, setAiReview] = useState<{
    x: number;
    y: number;
    selectedText: string;
    context?: string;
    contextType: InlineReviewContextType;
  } | null>(null);
  const [showFlashcardModal, setShowFlashcardModal] = useState(false);
  const [flashcardInitialWord, setFlashcardInitialWord] = useState("");
  const [flashcardInitialExample, setFlashcardInitialExample] = useState("");

  const openEssayToolbar = useCallback(
    (
      task: 1 | 2,
      text: string,
      x: number,
      y: number,
      meta?: {
        approxPlainStart: number;
        approxPlainEnd: number;
        docFrom: number;
        docTo: number;
      },
    ) => {
      const html = task === 1 ? task1Html : task2Html;
      const segmentId =
        task === 1
          ? WRITING_ESSAY_SEGMENT_IDS.task1
          : WRITING_ESSAY_SEGMENT_IDS.task2;
      const start = meta?.approxPlainStart ?? 0;
      const end = meta?.approxPlainEnd ?? start + text.length;
      const highlightId = highlights.find(
        (h) => h.segmentId === segmentId && start >= h.start && end <= h.end,
      )?.id;
      setEssayToolbar({
        anchor: { x, top: y - 8, bottom: y },
        selectedText: text,
        sentenceContext: essayPlainTextFromHtml(html),
        hasHighlightId: Boolean(highlightId),
        task,
        segmentId,
        start,
        end,
        docFrom: meta?.docFrom,
        docTo: meta?.docTo,
        highlightId,
      });
    },
    [task1Html, task2Html, highlights],
  );

  const handleEssayCommentClick = useCallback(
    (comment: string) => {
      if (!essayToolbar) return;
      const { task, segmentId, start, end, selectedText, docFrom, docTo } =
        essayToolbar;
      const id = addHighlight(
        segmentId,
        start,
        end,
        "comment",
        comment,
        selectedText.trim(),
      );
      if (!id) return;
      const ref = task === 1 ? task1EditorRef : task2EditorRef;
      if (
        typeof docFrom === "number" &&
        typeof docTo === "number" &&
        docTo > docFrom
      ) {
        ref.current?.applyEssayNoteAtDocRange(docFrom, docTo, id, comment);
      } else {
        ref.current?.applyEssayNoteAtPlainOffsets(start, end, id, comment);
      }
      window.getSelection()?.removeAllRanges();
      setEssayToolbar(null);
    },
    [essayToolbar, addHighlight],
  );

  const insertEssayTextFromTranslation = useCallback(
    (text: string) => {
      const ref = essayToolbar?.task === 2 ? task2EditorRef : task1EditorRef;
      ref.current?.replaceSelection(text);
    },
    [essayToolbar?.task],
  );

  const openEssayNoteEdit = useCallback(
    (id: string, comment: string, x: number, y: number) => {
      setInlineReview({ id, comment, x, y });
    },
    [],
  );

  const removeEssayHighlight = useCallback(
    (id: string) => {
      const target = highlights.find((h) => h.id === id);
      if (target?.segmentId === WRITING_ESSAY_SEGMENT_IDS.task1) {
        task1EditorRef.current?.removeEssayNoteMark(id);
      } else if (target?.segmentId === WRITING_ESSAY_SEGMENT_IDS.task2) {
        task2EditorRef.current?.removeEssayNoteMark(id);
      }
      removeHighlight(id);
    },
    [highlights, removeHighlight],
  );

  const updateEssayHighlightComment = useCallback(
    (id: string, comment: string) => {
      const target = highlights.find((h) => h.id === id);
      if (target?.segmentId === WRITING_ESSAY_SEGMENT_IDS.task1) {
        task1EditorRef.current?.updateEssayNoteMarkComment(id, comment);
      } else if (target?.segmentId === WRITING_ESSAY_SEGMENT_IDS.task2) {
        task2EditorRef.current?.updateEssayNoteMarkComment(id, comment);
      }
      updateHighlightComment(id, comment);
    },
    [highlights, updateHighlightComment],
  );

  const beginAddEssayNote = useCallback(
    (task: 1 | 2) => {
      const ref = task === 1 ? task1EditorRef : task2EditorRef;
      const sel = ref.current?.getSelectionForLookup();
      if (!sel) return;
      const segmentId = task === 1 ? WRITING_ESSAY_SEGMENT_IDS.task1 : WRITING_ESSAY_SEGMENT_IDS.task2;
      setDirectNoteAdd({
        task,
        segmentId,
        start: sel.approxPlainStart,
        end: sel.approxPlainEnd,
        selectedText: sel.text,
        docFrom: sel.docFrom,
        docTo: sel.docTo,
        x: sel.x,
        y: sel.y,
      });
    },
    [],
  );

  useEssayToolbarKeyboard(essayToolbar, {
    onFlashcard: (word) => {
      setFlashcardInitialWord(word);
      setFlashcardInitialExample(essayToolbar?.sentenceContext?.trim() ?? "");
      setShowFlashcardModal(true);
      setEssayToolbar(null);
    },
    onPendingAction: setEssayPendingAction,
    onExplain: (word) => {
      if (!essayToolbar) return;
      setAiReview({
        x: essayToolbar.anchor.x,
        y: essayToolbar.anchor.top,
        selectedText: word,
        context: essayToolbar.sentenceContext ?? undefined,
        contextType:
          essayToolbar.task === 1 ? "writing-task1" : "writing-task2",
      });
      setEssayToolbar(null);
    },
  });

  return (
    <>
      <section className="border-b border-zinc-200 pb-6 dark:border-zinc-700">
        <div className="mb-2">
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            {t("writingTask1")}
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            {t("writingTask1Desc")}
          </p>
        </div>
        <WritingTask1SplitLayout
          imageUrl={task1ImageUrl ?? null}
          imageAlt={task1ImageAlt}
          prompt={
            <p className="whitespace-pre-line text-sm leading-relaxed text-zinc-900 dark:text-zinc-100 sm:text-[15px] sm:leading-7">
              <HighlightableSegment id={task1Prompt.segmentId}>
                {task1Prompt.text}
              </HighlightableSegment>
            </p>
          }
        >
          <label className="mb-2 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
            {task1Label}
          </label>
          <RichTextEditor
            ref={task1EditorRef}
            value={task1Html}
            onChange={onTask1HtmlChange}
            placeholder={task1Placeholder}
            minHeightClassName="min-h-[280px] lg:min-h-[360px]"
            essayNoteHighlights={task1EssayNotes}
            essayNoteSegmentId={WRITING_ESSAY_SEGMENT_IDS.task1}
            onEssayNoteMarkClick={openEssayNoteEdit}
            onTextSelected={(text, x, y, meta) => {
              openEssayToolbar(1, text, x, y, meta);
            }}
            onNoteShortcut={() => beginAddEssayNote(1)}
            onTextSelectionCleared={() => setEssayToolbar(null)}
          />
        </WritingTask1SplitLayout>
      </section>

      <section className="pt-6">
        <h2 className="mb-3 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          {t("writingTask2")}
        </h2>
        <p className="mb-1 text-xs text-zinc-500 dark:text-zinc-400">
          {t("writingTask2Desc")}
        </p>
        <div className="mb-4 rounded-xl border border-zinc-200 bg-zinc-50/50 p-4 dark:border-zinc-700 dark:bg-zinc-800/50">
          <p className="whitespace-pre-line text-zinc-900 dark:text-zinc-100">
            <HighlightableSegment id={task2Prompt.segmentId}>
              {task2Prompt.text}
            </HighlightableSegment>
          </p>
        </div>
        <label className="mb-2 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
          {task2Label}
        </label>
        <RichTextEditor
          ref={task2EditorRef}
          value={task2Html}
          onChange={onTask2HtmlChange}
          placeholder={task2Placeholder}
          minHeightClassName="min-h-[300px]"
          essayNoteHighlights={task2EssayNotes}
          essayNoteSegmentId={WRITING_ESSAY_SEGMENT_IDS.task2}
          onEssayNoteMarkClick={openEssayNoteEdit}
          onTextSelected={(text, x, y, meta) => {
            openEssayToolbar(2, text, x, y, meta);
          }}
          onNoteShortcut={() => beginAddEssayNote(2)}
          onTextSelectionCleared={() => setEssayToolbar(null)}
        />
      </section>

      {essayToolbar ? (
        <IeltsExamLookupStack
          toolbar={essayToolbar}
          dismissRootRef={contentRef}
          showHighlightButtons={false}
          onHighlight={() => {}}
          onUnhighlight={() => {}}
          onFlashcard={(word) => {
            setFlashcardInitialWord(word);
            setFlashcardInitialExample(essayToolbar.sentenceContext?.trim() ?? "");
            setShowFlashcardModal(true);
            setEssayToolbar(null);
          }}
          onAiReview={(text) => {
            setAiReview({
              x: essayToolbar.anchor.x,
              y: essayToolbar.anchor.top,
              selectedText: text,
              context: essayToolbar.sentenceContext ?? undefined,
              contextType:
                essayToolbar.task === 1 ? "writing-task1" : "writing-task2",
            });
            setEssayToolbar(null);
          }}
          onComment={handleEssayCommentClick}
          onInsertText={insertEssayTextFromTranslation}
          pendingAction={essayPendingAction}
          onPendingActionHandled={() => setEssayPendingAction(null)}
          onClose={() => setEssayToolbar(null)}
        />
      ) : null}

      {aiReview ? (
        <InlineReviewPopup
          x={aiReview.x}
          y={aiReview.y}
          selectedText={aiReview.selectedText}
          context={aiReview.context}
          contextType={aiReview.contextType}
          onClose={() => setAiReview(null)}
        />
      ) : null}

      {inlineReview ? (
        <CommentEditPopover
          x={inlineReview.x}
          y={inlineReview.y}
          initialComment={inlineReview.comment}
          onSave={(comment) => {
            updateEssayHighlightComment(inlineReview.id, comment);
            setInlineReview(null);
          }}
          onDelete={() => {
            removeEssayHighlight(inlineReview.id);
            setInlineReview(null);
          }}
          onClose={() => setInlineReview(null)}
        />
      ) : null}

      {directNoteAdd ? (
        <CommentEditPopover
          x={directNoteAdd.x}
          y={directNoteAdd.y}
          initialComment=""
          title="Add note"
          onSave={(comment) => {
            const { task, segmentId, start, end, selectedText, docFrom, docTo } = directNoteAdd;
            const id = addHighlight(segmentId, start, end, "comment", comment, selectedText.trim());
            if (id) {
              const ref = task === 1 ? task1EditorRef : task2EditorRef;
              if (typeof docFrom === "number" && typeof docTo === "number" && docTo > docFrom) {
                ref.current?.applyEssayNoteAtDocRange(docFrom, docTo, id, comment);
              } else {
                ref.current?.applyEssayNoteAtPlainOffsets(start, end, id, comment);
              }
              window.getSelection()?.removeAllRanges();
            }
            setDirectNoteAdd(null);
          }}
          onClose={() => setDirectNoteAdd(null)}
        />
      ) : null}

      {showFlashcardModal ? (
        <AddFlashcardModal
          initialWord={flashcardInitialWord}
          initialExample={flashcardInitialExample}
          onClose={() => {
            setShowFlashcardModal(false);
            setFlashcardInitialWord("");
            setFlashcardInitialExample("");
          }}
        />
      ) : null}
    </>
  );
}
