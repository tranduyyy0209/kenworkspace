import { Extension, findParentNode } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { EditorState, Transaction } from "@tiptap/pm/state";

function isEmptyParagraph(node: ProseMirrorNode | null | undefined): boolean {
  return node?.type.name === "paragraph" && node.content.size === 0;
}

/** Giữ tối đa một đoạn trống ngay sau bảng; trả về vị trí đặt cursor. */
function focusAfterTable(
  state: EditorState,
  tableEndPos: number,
): { tr: Transaction; cursorPos: number } | null {
  const p = state.schema.nodes.paragraph;
  if (!p) return null;

  let tr = state.tr;
  let pos = tableEndPos;
  let $pos = tr.doc.resolve(pos);
  const emptyParagraphs: { from: number; to: number }[] = [];

  while (isEmptyParagraph($pos.nodeAfter)) {
    const node = $pos.nodeAfter!;
    emptyParagraphs.push({ from: pos, to: pos + node.nodeSize });
    pos += node.nodeSize;
    $pos = tr.doc.resolve(pos);
  }

  if (emptyParagraphs.length > 1) {
    for (let i = emptyParagraphs.length - 1; i >= 1; i--) {
      const { from, to } = emptyParagraphs[i]!;
      tr = tr.delete(from, to);
    }
    pos = emptyParagraphs[0]!.from;
  }

  $pos = tr.doc.resolve(pos);
  const after = $pos.nodeAfter;

  if (after?.isTextblock) {
    return { tr, cursorPos: pos + 1 };
  }

  const paragraph = p.create();
  tr = tr.insert(pos, paragraph);
  return { tr, cursorPos: pos + 1 };
}

/**
 * Trong bảng TipTap, cursor dễ “kẹt” — không ra được đoạn phía dưới.
 * Cmd/Ctrl+Enter: chèn đoạn văn ngay sau bảng và đưa cursor xuống đó.
 */
export const TiptapTableExit = Extension.create({
  name: "tiptapTableExit",
  addKeyboardShortcuts() {
    return {
      "Mod-Enter": ({ editor }) => {
        if (!editor.isActive("table")) {
          return false;
        }
        const { state } = editor;
        const table = findParentNode((node) => node.type.name === "table")(
          state.selection,
        );
        if (!table) {
          return false;
        }
        const tableEndPos = table.pos + table.node.nodeSize;
        const result = focusAfterTable(state, tableEndPos);
        if (!result) {
          return false;
        }
        const { tr, cursorPos } = result;
        tr.setSelection(TextSelection.near(tr.doc.resolve(cursorPos)));
        editor.view.dispatch(tr);
        return true;
      },
      Escape: ({ editor }) => {
        if (!editor.isActive("table")) {
          return false;
        }
        const { state } = editor;
        const table = findParentNode((node) => node.type.name === "table")(
          state.selection,
        );
        if (!table) {
          return false;
        }
        const tableEndPos = table.pos + table.node.nodeSize;
        const result = focusAfterTable(state, tableEndPos);
        if (!result) {
          return false;
        }
        const { tr, cursorPos } = result;
        tr.setSelection(TextSelection.near(tr.doc.resolve(cursorPos)));
        editor.view.dispatch(tr);
        return true;
      },
    };
  },
  addProseMirrorPlugins() {
    const clickExitKey = new PluginKey("kenTableClickExit");
    return [
      new Plugin({
        key: clickExitKey,
        props: {
          handleDOMEvents: {
            mousedown: (view, event) => {
              if (!view.editable || event.button !== 0) return false;
              const target = event.target as HTMLElement | null;
              if (!target) return false;
              const wrapper = target.closest(".tableWrapper") as HTMLElement | null;
              const tableFromSelection = findParentNode(
                (node) => node.type.name === "table",
              )(view.state.selection);
              if (!tableFromSelection) return false;
              const tablePos = tableFromSelection.pos;
              const tableNode = tableFromSelection.node;
              const tableDom =
                (view.nodeDOM(tablePos) as HTMLElement | null) ??
                wrapper ??
                null;
              const tableEl =
                tableDom?.matches?.("table")
                  ? tableDom
                  : (tableDom?.querySelector?.("table") as HTMLElement | null);
              if (!tableEl) return false;
              const rect = tableEl.getBoundingClientRect();

              const clickedInsideTable = Boolean(target.closest("table"));
              if (clickedInsideTable) return false;

              // If user clicks anywhere below the table while cursor is inside table,
              // create a paragraph after table so cursor can escape immediately.
              if (event.clientY <= rect.bottom + 2) return false;

              const tableEndPos = tablePos + tableNode.nodeSize;
              const result = focusAfterTable(view.state, tableEndPos);
              if (!result) return false;
              const { tr, cursorPos } = result;
              tr.setSelection(TextSelection.near(tr.doc.resolve(cursorPos)));
              view.dispatch(tr);
              event.preventDefault();
              return true;
            },
          },
        },
      }),
    ];
  },
});
