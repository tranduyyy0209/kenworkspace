"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  AddFlashcardModal,
  HighlightsContext,
  IeltsExamLookupStack,
  getSelectionHighlightInfo,
  type Highlight,
} from "@/components/ielts";
import { useIeltsExamSelection } from "@/hooks/use-ielts-exam-selection";

/**
 * The tools of the real test (highlight, look up, flashcard) for the text
 * inside. Highlights live only as long as this is mounted: never saved.
 */
export function RedoStudyTools({ children }: { children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [flashcard, setFlashcard] = useState<{ word: string; example: string } | null>(null);

  const addHighlight = useCallback((segmentId: string, start: number, end: number): string | null => {
    if (start >= end) return null;
    const id = crypto.randomUUID();
    setHighlights((prev) => {
      // Overlapping ones become one, so a single click removes it.
      const touches = (h: Highlight) => h.segmentId === segmentId && h.start <= end && h.end >= start;
      const old = prev.filter(touches);
      return [
        ...prev.filter((h) => !touches(h)),
        {
          id,
          segmentId,
          start: Math.min(start, ...old.map((h) => h.start)),
          end: Math.max(end, ...old.map((h) => h.end)),
        },
      ];
    });
    return id;
  }, []);
  const removeHighlight = useCallback((id: string) => {
    setHighlights((prev) => prev.filter((h) => h.id !== id));
  }, []);

  const openFlashcard = useCallback((word: string, sentence?: string | null) => {
    setFlashcard({ word, example: sentence?.trim() ?? "" });
  }, []);

  const scopeRefs = useMemo(() => [rootRef], []);
  const getSegmentInfo = useCallback(
    () => getSelectionHighlightInfo(window.getSelection(), highlights),
    [highlights],
  );
  const actions = useMemo(
    () => ({
      highlight: ({ segmentId, start, end }: { segmentId: string; start: number; end: number }) => {
        addHighlight(segmentId, start, end);
      },
      unhighlight: removeHighlight,
      flashcard: openFlashcard,
    }),
    [addHighlight, removeHighlight, openFlashcard],
  );
  const { toolbar, clearToolbar, pendingAction, consumePendingAction, preserveSelection } = useIeltsExamSelection({
    scopeRefs,
    getSegmentInfo,
    actions,
    enabled: !flashcard,
  });

  // Esc closes the tool on top; prevented, so the dialog behind stays open.
  const toolOpen = Boolean(toolbar || flashcard);
  useEffect(() => {
    if (!toolOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") e.preventDefault();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [toolOpen]);

  const highlightsValue = useMemo(
    () => ({ highlights, addHighlight, removeHighlight, updateHighlightComment: () => undefined }),
    [highlights, addHighlight, removeHighlight],
  );

  return (
    <HighlightsContext.Provider value={highlightsValue}>
      <div ref={rootRef}>{children}</div>
      {toolOpen
        ? createPortal(
            // Above the dialog (z 9998).
            <div className="relative z-[9999]">
              {toolbar ? (
                <IeltsExamLookupStack
                  toolbar={toolbar}
                  dismissRootRef={rootRef}
                  showHighlightButtons
                  onHighlight={() => {
                    addHighlight(toolbar.segmentId, toolbar.start, toolbar.end);
                    clearToolbar();
                  }}
                  onUnhighlight={() => {
                    if (toolbar.highlightId) removeHighlight(toolbar.highlightId);
                    clearToolbar();
                  }}
                  onFlashcard={(word) => openFlashcard(word, toolbar.sentenceContext)}
                  onClose={clearToolbar}
                  pendingAction={pendingAction}
                  onPendingActionHandled={consumePendingAction}
                  onPreserveSelection={preserveSelection}
                />
              ) : null}
              {flashcard ? (
                <AddFlashcardModal
                  initialWord={flashcard.word}
                  initialExample={flashcard.example}
                  onClose={() => setFlashcard(null)}
                />
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </HighlightsContext.Provider>
  );
}
