import type { Editor } from "@tiptap/core";
import {
  diaryPlainTextToParagraphHtml,
  isEmptyDiaryHtml,
} from "@/lib/diary-dictation-html";

function splitDictationLines(plainText: string): string[] {
  return plainText
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/** Insert dictated text at the current caret — not at the end of the document. */
export function insertDictationInTipTap(
  editor: Editor,
  plainText: string,
): boolean {
  const lines = splitDictationLines(plainText);
  if (lines.length === 0) return false;

  const docText = editor.state.doc.textContent.trim();
  if (docText.length === 0) {
    editor.chain().focus().setContent(diaryPlainTextToParagraphHtml(plainText)).run();
    return true;
  }

  const { empty } = editor.state.selection;
  if (!empty) {
    editor.chain().focus().deleteSelection().run();
  } else {
    editor.chain().focus().run();
  }

  const { from } = editor.state.selection;

  if (lines.length === 1) {
    const line = lines[0]!;
    const $from = editor.state.doc.resolve(from);
    const parent = $from.parent;
    const inTextblock =
      parent.isTextblock && parent.type.name === "paragraph";
    const blockText = parent.textContent;
    const atBlockStart = $from.parentOffset === 0;
    const atBlockEnd = $from.parentOffset === parent.content.size;

    let chunk = line;
    if (inTextblock && blockText.length > 0) {
      if (atBlockStart) chunk = `${line} `;
      else if (atBlockEnd) chunk = ` ${line}`;
      else chunk = ` ${line} `;
    }

    editor.chain().focus().insertContent(chunk).run();
    return true;
  }

  const blocks = lines.map((line) => ({
    type: "paragraph" as const,
    content: [{ type: "text" as const, text: line }],
  }));

  editor.chain().focus().insertContent(blocks).run();
  return true;
}

/** Fallback when the TipTap instance is not mounted yet. */
export function appendDictationToDiaryHtmlAtEnd(
  html: string,
  plainText: string,
): string {
  const trimmed = plainText.trim();
  if (!trimmed) return html;

  if (isEmptyDiaryHtml(html)) {
    return diaryPlainTextToParagraphHtml(trimmed);
  }

  const block = diaryPlainTextToParagraphHtml(trimmed);
  const base = html.trimEnd();
  return `${base}${block}`;
}
