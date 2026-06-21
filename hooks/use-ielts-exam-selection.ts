"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useSyncedRef } from "@/hooks/use-synced-ref";
import type { IeltsExamToolbarState } from "@/components/ielts/IeltsExamLookupStack";
import type { SelectionHighlightInfo } from "@/components/ielts/getSelectionHighlightInfo";
import { getSelectionAnchor } from "@/lib/selection-anchor";
import { getSentenceContextFromRange } from "@/lib/selection-sentence-context";
import { isRangeInsideEssayEditor } from "@/lib/ielts-selection-essay-editor";
import {
  isIeltsSelectionNoteShortcut,
  shouldIgnoreIeltsSelectionNoteShortcut,
} from "@/lib/ielts-selection-note-shortcut";
import {
  applyWordExpandedSelection,
  cloneSelectionRange,
  expandRangeToWord,
  isRangeInsideRoots,
  isTypingTarget,
  restoreSelectionRange,
} from "@/lib/ielts-selection-range";

export type IeltsExamSelectionToolbar = IeltsExamToolbarState & {
  segmentId: string;
  start: number;
  end: number;
  highlightId?: string;
};

export type IeltsExamSelectionActions = {
  highlight: (info: Pick<
    IeltsExamSelectionToolbar,
    "segmentId" | "start" | "end"
  >) => void;
  unhighlight: (highlightId: string) => void;
  flashcard: (word: string, sentenceContext: string | null) => void;
  explain?: (text: string, sentenceContext: string | null) => void;
};

export type IeltsExamSelectionPendingAction = "note" | "explain" | "lookup" | null;

type Options = {
  scopeRefs: RefObject<HTMLElement | null>[];
  getSegmentInfo: () => SelectionHighlightInfo | null;
  actions: IeltsExamSelectionActions;
  isDraggingRef?: RefObject<boolean>;
  enabled?: boolean;
  mapToolbar?: (
    base: IeltsExamSelectionToolbar,
  ) => IeltsExamSelectionToolbar;
  enrichToolbar?: (
    base: IeltsExamSelectionToolbar,
    range: Range,
  ) => IeltsExamSelectionToolbar;
};

function rootsFromRefs(refs: RefObject<HTMLElement | null>[]): HTMLElement[] {
  return refs.map((r) => r.current).filter((r): r is HTMLElement => Boolean(r));
}

function buildToolbar(
  info: SelectionHighlightInfo,
  sel: Selection,
  range: Range,
  mapToolbar?: Options["mapToolbar"],
  enrichToolbar?: Options["enrichToolbar"],
): IeltsExamSelectionToolbar | null {
  const anchor = getSelectionAnchor(range);
  if (!anchor) return null;
  let base: IeltsExamSelectionToolbar = {
    anchor,
    segmentId: info.segmentId,
    start: info.start,
    end: info.end,
    highlightId: info.highlightId,
    selectedText: sel.toString(),
    sentenceContext: getSentenceContextFromRange(range),
    hasHighlightId: Boolean(info.highlightId),
  };
  if (mapToolbar) base = mapToolbar(base);
  if (enrichToolbar) base = enrichToolbar(base, range);
  return base;
}

export function useIeltsExamSelection({
  scopeRefs,
  getSegmentInfo,
  actions,
  isDraggingRef,
  enabled = true,
  mapToolbar,
  enrichToolbar,
}: Options) {
  const [toolbar, setToolbar] = useState<IeltsExamSelectionToolbar | null>(null);
  const [pendingAction, setPendingAction] =
    useState<IeltsExamSelectionPendingAction>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const altDragRef = useRef(false);
  const toolbarRef = useSyncedRef(toolbar);

  const clearToolbar = useCallback(() => {
    setToolbar(null);
    setPendingAction(null);
    savedRangeRef.current = null;
    window.getSelection()?.removeAllRanges();
  }, []);

  const openToolbarFromRange = useCallback(
    (range: Range, action?: IeltsExamSelectionPendingAction) => {
      const sel = window.getSelection();
      if (!sel) return;
      sel.removeAllRanges();
      sel.addRange(range);
      const info = getSegmentInfo();
      if (!info) return;
      const next = buildToolbar(info, sel, range, mapToolbar, enrichToolbar);
      if (!next) return;
      savedRangeRef.current = range.cloneRange();
      setToolbar(next);
      if (action) setPendingAction(action);
    },
    [getSegmentInfo, mapToolbar, enrichToolbar],
  );

  const tryOpenToolbar = useCallback(
    (action?: IeltsExamSelectionPendingAction) => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return false;
      let range = sel.getRangeAt(0);
      if (isRangeInsideEssayEditor(range)) return false;
      const roots = rootsFromRefs(scopeRefs);
      if (!isRangeInsideRoots(range, roots)) return false;
      const root = roots.find(
        (r) =>
          r &&
          (r.contains(range.startContainer) || r.contains(range.endContainer)),
      );
      if (root) {
        const applied = applyWordExpandedSelection(root, sel);
        if (applied) range = applied.range;
      }
      const info = getSegmentInfo();
      if (!info) return false;
      const next = buildToolbar(info, sel, range, mapToolbar, enrichToolbar);
      if (!next) return false;
      savedRangeRef.current = cloneSelectionRange(sel);
      setToolbar(next);
      if (action) setPendingAction(action);
      return true;
    },
    [getSegmentInfo, mapToolbar, enrichToolbar, scopeRefs],
  );

  const runShortcut = useCallback(
    (key: string, opts?: { requireToolbar?: boolean }) => {
      if (!enabled) return false;
      const current = toolbarRef.current;
      if (opts?.requireToolbar && !current) return false;

      const sel = window.getSelection();
      const range = cloneSelectionRange(sel) ?? savedRangeRef.current;
      const roots = rootsFromRefs(scopeRefs);
      if (range && !isRangeInsideRoots(range, roots)) return false;

      const info =
        getSegmentInfo() ??
        (current
          ? {
              segmentId: current.segmentId,
              start: current.start,
              end: current.end,
              highlightId: current.highlightId,
              x: current.anchor.x,
              y: current.anchor.top,
            }
          : null);
      if (!info) return false;

      const word =
        current?.selectedTextWords?.trim() ||
        current?.selectedText.trim() ||
        sel?.toString().trim() ||
        "";
      const sentenceContext = current?.sentenceContext ?? null;

      if (key === "h" || key === "H") {
        actions.highlight({
          segmentId: info.segmentId,
          start: info.start,
          end: info.end,
        });
        clearToolbar();
        return true;
      }
      if (key === "f" || key === "F") {
        if (!word) return false;
        actions.flashcard(word, sentenceContext);
        clearToolbar();
        return true;
      }
      if (key === "n" || key === "N") {
        if (!tryOpenToolbar("note")) openToolbarFromRange(range!, "note");
        return true;
      }
      if (key === "l" || key === "L") {
        if (!tryOpenToolbar("lookup")) openToolbarFromRange(range!, "lookup");
        return true;
      }
      if (key === "e" || key === "E") {
        if (actions.explain && word) {
          actions.explain(word, sentenceContext);
          clearToolbar();
          return true;
        }
        if (!tryOpenToolbar("explain")) openToolbarFromRange(range!, "explain");
        return true;
      }
      if (key === "Delete" || key === "Backspace") {
        const hid = info.highlightId ?? current?.highlightId;
        if (!hid) return false;
        actions.unhighlight(hid);
        clearToolbar();
        return true;
      }
      return false;
    },
    [
      actions,
      clearToolbar,
      enabled,
      getSegmentInfo,
      openToolbarFromRange,
      scopeRefs,
      tryOpenToolbar,
      toolbarRef,
    ],
  );

  useEffect(() => {
    if (!enabled) return;

    const onMouseUp = () => {
      if (isDraggingRef?.current) return;
      if (altDragRef.current) {
        altDragRef.current = false;
        const info = getSegmentInfo();
        if (info) {
          actions.highlight({
            segmentId: info.segmentId,
            start: info.start,
            end: info.end,
          });
        }
        clearToolbar();
        return;
      }
      window.setTimeout(() => {
        if (!tryOpenToolbar() && toolbarRef.current) {
          const sel = window.getSelection();
          if (!sel || sel.isCollapsed || !sel.toString().trim()) {
            clearToolbar();
          }
        }
      }, 0);
    };

    const onMouseDown = (e: MouseEvent) => {
      if (!e.altKey) return;
      const roots = rootsFromRefs(scopeRefs);
      if (!(e.target instanceof Node)) return;
      if (!roots.some((r) => r.contains(e.target as Node))) return;
      altDragRef.current = true;
    };

    const onDblClick = (e: MouseEvent) => {
      const roots = rootsFromRefs(scopeRefs);
      const target = e.target;
      if (!(target instanceof Node)) return;
      const root = roots.find((r) => r.contains(target));
      if (!root) return;
      window.setTimeout(() => {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return;
        const range = sel.getRangeAt(0);
        const expanded = expandRangeToWord(range, root);
        if (expanded) {
          sel.removeAllRanges();
          sel.addRange(expanded);
        }
        tryOpenToolbar();
      }, 0);
    };

    const onNoteShortcutKeyDown = (e: KeyboardEvent) => {
      if (!isIeltsSelectionNoteShortcut(e)) return;
      if (shouldIgnoreIeltsSelectionNoteShortcut(e.target)) return;
      const sel = window.getSelection();
      const range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
      if (range && isRangeInsideEssayEditor(range)) return;
      e.preventDefault();
      e.stopPropagation();
      runShortcut("n");
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isIeltsSelectionNoteShortcut(e)) return;
      if (isTypingTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key;
      if (!["h", "H", "f", "F", "l", "L", "n", "N", "e", "E", "Delete", "Backspace"].includes(k)) {
        return;
      }
      const handled = runShortcut(k);
      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    document.addEventListener("keydown", onNoteShortcutKeyDown, true);
    document.addEventListener("mouseup", onMouseUp);
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("dblclick", onDblClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onNoteShortcutKeyDown, true);
      document.removeEventListener("mouseup", onMouseUp);
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("dblclick", onDblClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [
    actions,
    clearToolbar,
    enabled,
    getSegmentInfo,
    isDraggingRef,
    runShortcut,
    scopeRefs,
    tryOpenToolbar,
  ]);

  const preserveSelection = useCallback(() => {
    restoreSelectionRange(savedRangeRef.current);
  }, []);

  const consumePendingAction = useCallback(() => {
    const action = pendingAction;
    setPendingAction(null);
    return action;
  }, [pendingAction]);

  return {
    toolbar,
    setToolbar,
    clearToolbar,
    pendingAction,
    consumePendingAction,
    preserveSelection,
    savedRangeRef,
    runShortcut,
  };
}
