"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import {
  HighlightsContext,
  IeltsExamLookupStack,
  getSelectionHighlightInfo,
  type IeltsExamToolbarState,
} from "@/components/ielts";
import { CommentEditPopover } from "@/components/ielts/CommentEditPopover";
import { InlineReviewPopup } from "@/components/ielts/InlineReviewPopup";
import { isRangeInsideEssayEditor } from "@/lib/ielts-selection-essay-editor";
import {
  isIeltsSelectionNoteShortcut,
  shouldIgnoreIeltsSelectionNoteShortcut,
} from "@/lib/ielts-selection-note-shortcut";
import { getSelectionAnchor } from "@/lib/selection-anchor";
import { getSentenceContextFromRange } from "@/lib/selection-sentence-context";
import type { IeltsSharedReviewExamType } from "@/lib/ielts-shared-reviews";
import type { IeltsExamSelectionPendingAction } from "@/hooks/use-ielts-exam-selection";
import { useIeltsSharedReviewSync } from "@/lib/use-ielts-shared-review-sync";

const AddFlashcardModal = dynamic(
  () => import("@/components/ielts/AddFlashcardModal").then((m) => m.AddFlashcardModal),
  { ssr: false },
);

/** Shared public review notes (highlights + comments) for one Cam speaking test. */
export function SpeakingCamReviewLayer({
  setId,
  testId,
  examType = "speaking_cam",
  children,
}: {
  setId: string;
  testId: string;
  examType?: IeltsSharedReviewExamType;
  children: ReactNode;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const { highlights, setHighlights } = useIeltsSharedReviewSync(
    examType,
    setId,
    testId,
  );
  const [toolbar, setToolbar] = useState<
    (IeltsExamToolbarState & {
      segmentId: string;
      start: number;
      end: number;
      highlightId?: string;
    }) | null
  >(null);
  const [pendingAction, setPendingAction] =
    useState<IeltsExamSelectionPendingAction>(null);
  const [inlineReview, setInlineReview] = useState<{
    id: string;
    comment: string;
    x: number;
    y: number;
  } | null>(null);
  const [aiReview, setAiReview] = useState<{
    x: number;
    y: number;
    selectedText: string;
    context?: string;
  } | null>(null);
  const [showFlashcardModal, setShowFlashcardModal] = useState(false);
  const [flashcardInitialWord, setFlashcardInitialWord] = useState("");
  const [flashcardInitialExample, setFlashcardInitialExample] = useState("");

  const addHighlight = useCallback(
    (
      segmentId: string,
      start: number,
      end: number,
      type?: "comment",
      comment?: string,
      snippet?: string,
    ): string | null => {
      if (start >= end) return null;
      const id = crypto.randomUUID();
      setHighlights((prev) => [
        ...prev,
        {
          id,
          segmentId,
          start,
          end,
          ...(type ? { type } : {}),
          ...(comment !== undefined ? { comment } : {}),
          ...(snippet ? { snippet } : {}),
        },
      ]);
      return id;
    },
    [setHighlights],
  );

  const removeHighlight = useCallback(
    (id: string) => {
      setHighlights((prev) => prev.filter((h) => h.id !== id));
    },
    [setHighlights],
  );

  const updateHighlightComment = useCallback(
    (id: string, comment: string) => {
      setHighlights((prev) =>
        prev.map((h) => (h.id === id ? { ...h, comment } : h)),
      );
    },
    [setHighlights],
  );

  const getSelectionSegmentInfo = useCallback(() => {
    return getSelectionHighlightInfo(window.getSelection(), highlights);
  }, [highlights]);

  useEffect(() => {
    const onMouseUp = () => {
      if (!contentRef.current) return;
      setTimeout(() => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
          setToolbar(null);
          return;
        }
        const range = sel.getRangeAt(0);
        if (isRangeInsideEssayEditor(range)) {
          setToolbar(null);
          return;
        }
        const inContent =
          contentRef.current?.contains(range.startContainer) ||
          contentRef.current?.contains(range.endContainer);
        if (!inContent) {
          setToolbar(null);
          return;
        }
        const info = getSelectionSegmentInfo();
        if (!info) {
          setToolbar(null);
          return;
        }
        const anchor = getSelectionAnchor(range);
        if (!anchor) {
          setToolbar(null);
          return;
        }
        setToolbar({
          anchor,
          segmentId: info.segmentId,
          start: info.start,
          end: info.end,
          highlightId: info.highlightId,
          selectedText: sel.toString(),
          sentenceContext: getSentenceContextFromRange(range),
          hasHighlightId: Boolean(info.highlightId),
        });
      }, 0);
    };
    document.addEventListener("mouseup", onMouseUp);
    return () => document.removeEventListener("mouseup", onMouseUp);
  }, [getSelectionSegmentInfo]);

  useEffect(() => {
    const openNoteFromSelection = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return false;
      const range = sel.getRangeAt(0);
      if (isRangeInsideEssayEditor(range)) return false;
      const inContent =
        contentRef.current?.contains(range.startContainer) ||
        contentRef.current?.contains(range.endContainer);
      if (!inContent) return false;
      const info = getSelectionSegmentInfo();
      if (!info) return false;
      const anchor = getSelectionAnchor(range);
      if (!anchor) return false;
      setToolbar({
        anchor,
        segmentId: info.segmentId,
        start: info.start,
        end: info.end,
        highlightId: info.highlightId,
        selectedText: sel.toString(),
        sentenceContext: getSentenceContextFromRange(range),
        hasHighlightId: Boolean(info.highlightId),
      });
      setPendingAction("note");
      return true;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (!isIeltsSelectionNoteShortcut(e)) return;
      if (shouldIgnoreIeltsSelectionNoteShortcut(e.target)) return;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) return;
      if (isRangeInsideEssayEditor(sel.getRangeAt(0))) return;
      e.preventDefault();
      e.stopPropagation();
      if (toolbar) {
        setPendingAction("note");
        return;
      }
      openNoteFromSelection();
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [getSelectionSegmentInfo, toolbar]);

  const handleHighlightClick = useCallback(() => {
    if (!toolbar) return;
    addHighlight(toolbar.segmentId, toolbar.start, toolbar.end);
    window.getSelection()?.removeAllRanges();
    setToolbar(null);
  }, [toolbar, addHighlight]);

  const handleUnhighlightClick = useCallback(() => {
    if (!toolbar?.highlightId) return;
    removeHighlight(toolbar.highlightId);
    window.getSelection()?.removeAllRanges();
    setToolbar(null);
  }, [toolbar, removeHighlight]);

  const handleFlashcardClick = useCallback(
    (word: string) => {
      setFlashcardInitialWord(word);
      setFlashcardInitialExample(toolbar?.sentenceContext?.trim() ?? "");
      setShowFlashcardModal(true);
      window.getSelection()?.removeAllRanges();
      setToolbar(null);
    },
    [toolbar?.sentenceContext],
  );

  const handleCommentClick = useCallback(
    (comment: string) => {
      if (!toolbar) return;
      addHighlight(toolbar.segmentId, toolbar.start, toolbar.end, "comment", comment);
      window.getSelection()?.removeAllRanges();
      setToolbar(null);
    },
    [toolbar, addHighlight],
  );

  const handleAiReview = useCallback(
    (text: string) => {
      if (!toolbar) return;
      setAiReview({
        x: toolbar.anchor.x,
        y: toolbar.anchor.top,
        selectedText: text,
        context: toolbar.sentenceContext ?? undefined,
      });
      window.getSelection()?.removeAllRanges();
      setToolbar(null);
    },
    [toolbar],
  );

  return (
    <HighlightsContext.Provider
      value={{
        highlights,
        addHighlight,
        removeHighlight,
        updateHighlightComment,
        onCommentClick: (id, comment, x, y) =>
          setInlineReview({ id, comment, x, y }),
      }}
    >
      <div ref={contentRef}>{children}</div>

      {toolbar ? (
        <IeltsExamLookupStack
          toolbar={toolbar}
          dismissRootRef={contentRef}
          showHighlightButtons
          onHighlight={handleHighlightClick}
          onUnhighlight={handleUnhighlightClick}
          onFlashcard={handleFlashcardClick}
          onAiReview={handleAiReview}
          onComment={handleCommentClick}
          onClose={() => setToolbar(null)}
          pendingAction={pendingAction}
          onPendingActionHandled={() => setPendingAction(null)}
        />
      ) : null}

      {aiReview ? (
        <InlineReviewPopup
          x={aiReview.x}
          y={aiReview.y}
          selectedText={aiReview.selectedText}
          context={aiReview.context}
          contextType="reading"
          onClose={() => setAiReview(null)}
        />
      ) : null}

      {inlineReview ? (
        <CommentEditPopover
          x={inlineReview.x}
          y={inlineReview.y}
          initialComment={inlineReview.comment}
          onSave={(comment) => {
            updateHighlightComment(inlineReview.id, comment);
            setInlineReview(null);
          }}
          onDelete={() => {
            removeHighlight(inlineReview.id);
            setInlineReview(null);
          }}
          onClose={() => setInlineReview(null)}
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
    </HighlightsContext.Provider>
  );
}
