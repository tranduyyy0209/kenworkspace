import { Mark, mergeAttributes } from "@tiptap/core";
import type { Editor } from "@tiptap/core";
import type { Highlight } from "@/components/ielts";

export const EssayNoteMark = Mark.create({
  name: "essayNote",
  inclusive: false,
  addAttributes() {
    return {
      highlightId: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-highlight-id"),
        renderHTML: (attrs) =>
          attrs.highlightId
            ? { "data-highlight-id": String(attrs.highlightId) }
            : {},
      },
      comment: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-comment") ?? "",
        renderHTML: (attrs) =>
          attrs.comment ? { "data-comment": String(attrs.comment) } : {},
      },
    };
  },
  parseHTML() {
    return [{ tag: "mark[data-essay-note]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "mark",
      mergeAttributes(HTMLAttributes, {
        "data-essay-note": "",
        class:
          "essay-note-mark cursor-pointer rounded-sm bg-violet-200/80 text-inherit transition hover:bg-violet-300/80 dark:bg-violet-500/30 dark:hover:bg-violet-500/40",
      }),
      0,
    ];
  },
});

/** Plain text in the editor (space between blocks) — matches selection offsets. */
export function editorPlainText(editor: Editor): string {
  return editor.state.doc.textBetween(0, editor.state.doc.content.size, " ");
}

/** Map plain-text offset (TipTap `textBetween(…, " ")`) to a document position. */
function plainOffsetToDocPos(editor: Editor, plainOffset: number): number | null {
  if (plainOffset < 0) return null;
  const doc = editor.state.doc;
  const size = doc.content.size;
  let lo = 0;
  let hi = size;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const len = doc.textBetween(0, mid, " ").length;
    if (len < plainOffset) lo = mid + 1;
    else hi = mid;
  }
  if (doc.textBetween(0, lo, " ").length !== plainOffset) return null;
  return lo;
}

export function essaySelectionRange(editor: Editor): {
  text: string;
  plainStart: number;
  plainEnd: number;
  docFrom: number;
  docTo: number;
} | null {
  const { from, to } = editor.state.selection;
  if (from >= to) return null;
  const text = editor.state.doc.textBetween(from, to, " ");
  if (!text.trim()) return null;
  const plainStart = editor.state.doc.textBetween(0, from, " ").length;
  const plainEnd = editor.state.doc.textBetween(0, to, " ").length;
  return { text, plainStart, plainEnd, docFrom: from, docTo: to };
}

export function plainOffsetsToDocRange(
  editor: Editor,
  start: number,
  end: number,
): { from: number; to: number } | null {
  if (start < 0 || end <= start) return null;
  const from = plainOffsetToDocPos(editor, start);
  const to = plainOffsetToDocPos(editor, end);
  if (from == null || to == null || to <= from) return null;
  return { from, to };
}

function removeAllEssayNoteMarks(editor: Editor): void {
  const { state } = editor;
  let tr = state.tr;
  state.doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    for (const mark of node.marks) {
      if (mark.type.name === "essayNote") {
        tr = tr.removeMark(pos, pos + node.text.length, mark.type);
      }
    }
  });
  if (tr.docChanged) editor.view.dispatch(tr);
}

export function applyEssayNoteMarkAtSelection(
  editor: Editor,
  highlightId: string,
  comment: string,
): boolean {
  const { empty } = editor.state.selection;
  if (empty) return false;
  editor
    .chain()
    .focus()
    .setMark("essayNote", { highlightId, comment })
    .run();
  return true;
}

function clipRangesToTextblocks(
  editor: Editor,
  from: number,
  to: number,
): { from: number; to: number }[] {
  const ranges: { from: number; to: number }[] = [];
  editor.state.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isTextblock) return;
    const innerFrom = pos + 1;
    const innerTo = pos + node.nodeSize - 1;
    const clipFrom = Math.max(from, innerFrom);
    const clipTo = Math.min(to, innerTo);
    if (clipTo > clipFrom) ranges.push({ from: clipFrom, to: clipTo });
  });
  return ranges;
}

export function applyEssayNoteMarkAtDocRange(
  editor: Editor,
  docFrom: number,
  docTo: number,
  highlightId: string,
  comment: string,
): boolean {
  if (docTo <= docFrom) return false;
  const parts = clipRangesToTextblocks(editor, docFrom, docTo);
  const targets = parts.length ? parts : [{ from: docFrom, to: docTo }];
  let chain = editor.chain().focus();
  for (const part of targets) {
    chain = chain
      .setTextSelection(part)
      .setMark("essayNote", { highlightId, comment });
  }
  chain.run();
  return true;
}

export function applyEssayNoteMarkAtPlainOffsets(
  editor: Editor,
  start: number,
  end: number,
  highlightId: string,
  comment: string,
): boolean {
  const range = plainOffsetsToDocRange(editor, start, end);
  if (!range) return false;
  return applyEssayNoteMarkAtDocRange(
    editor,
    range.from,
    range.to,
    highlightId,
    comment,
  );
}

export function removeEssayNoteMarkById(editor: Editor, highlightId: string): void {
  const { state } = editor;
  let tr = state.tr;
  state.doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    for (const mark of node.marks) {
      if (
        mark.type.name === "essayNote" &&
        mark.attrs.highlightId === highlightId
      ) {
        tr = tr.removeMark(pos, pos + node.text.length, mark.type);
      }
    }
  });
  if (tr.docChanged) editor.view.dispatch(tr);
}

export function updateEssayNoteMarkComment(
  editor: Editor,
  highlightId: string,
  comment: string,
): void {
  const { state } = editor;
  let tr = state.tr;
  state.doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    for (const mark of node.marks) {
      if (
        mark.type.name === "essayNote" &&
        mark.attrs.highlightId === highlightId
      ) {
        const next = mark.type.create({ ...mark.attrs, comment });
        tr = tr.removeMark(pos, pos + node.text.length, mark.type);
        tr = tr.addMark(pos, pos + node.text.length, next);
      }
    }
  });
  if (tr.docChanged) editor.view.dispatch(tr);
}

function selectionTextMatchesSnippet(
  editor: Editor,
  from: number,
  to: number,
  snippet: string,
): boolean {
  const got = editor.state.doc.textBetween(from, to, " ").trim();
  const want = snippet.trim();
  if (!want) return false;
  return got === want || got.includes(want) || want.includes(got);
}

function findDocRangeForEssayHighlight(
  editor: Editor,
  h: Highlight,
  plain: string,
): { from: number; to: number } | null {
  const snippet = (h.snippet?.trim() || plain.slice(h.start, h.end)).trim();
  if (!snippet) return null;

  const stored = plainOffsetsToDocRange(editor, h.start, h.end);
  if (stored && selectionTextMatchesSnippet(editor, stored.from, stored.to, snippet)) {
    return stored;
  }

  const near = Math.max(0, h.start - 48);
  let idx = plain.indexOf(snippet, near);
  if (idx < 0) idx = plain.indexOf(snippet);
  if (idx < 0) return null;
  return plainOffsetsToDocRange(editor, idx, idx + snippet.length);
}

/** Re-apply violet note marks from shared highlight records (reload / paste). */
export function syncEssayNoteMarksFromHighlights(
  editor: Editor,
  highlights: Highlight[],
  segmentId: string,
): void {
  removeAllEssayNoteMarks(editor);
  const plain = editorPlainText(editor);
  const notes = highlights.filter(
    (h) => h.segmentId === segmentId && h.type === "comment",
  );
  for (const h of notes) {
    const range = findDocRangeForEssayHighlight(editor, h, plain);
    if (!range) continue;
    applyEssayNoteMarkAtDocRange(
      editor,
      range.from,
      range.to,
      h.id,
      h.comment ?? "",
    );
  }
}
