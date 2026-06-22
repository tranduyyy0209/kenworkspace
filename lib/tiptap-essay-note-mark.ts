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
          "essay-note-mark cursor-pointer rounded bg-violet-200/80 px-0.5 text-inherit underline decoration-violet-400 decoration-dotted underline-offset-2 transition hover:bg-violet-300/80 dark:bg-violet-500/30 dark:hover:bg-violet-500/40",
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

export function applyEssayNoteMarkAtPlainOffsets(
  editor: Editor,
  start: number,
  end: number,
  highlightId: string,
  comment: string,
): boolean {
  const range = plainOffsetsToDocRange(editor, start, end);
  if (!range) return false;
  editor
    .chain()
    .focus()
    .setTextSelection(range)
    .setMark("essayNote", { highlightId, comment })
    .run();
  return true;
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
    let start = h.start;
    let end = h.end;
    const snippet = plain.slice(start, end);
    if (!snippet) continue;
    let range = plainOffsetsToDocRange(editor, start, end);
    if (!range) {
      const near = Math.max(0, start - 24);
      const idx = plain.indexOf(snippet, near);
      if (idx < 0) continue;
      start = idx;
      end = idx + snippet.length;
      range = plainOffsetsToDocRange(editor, start, end);
    }
    if (!range) continue;
    editor
      .chain()
      .setTextSelection(range)
      .setMark("essayNote", {
        highlightId: h.id,
        comment: h.comment ?? "",
      })
      .run();
  }
}
