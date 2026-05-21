const BLOCK_TAGS = new Set([
  "P",
  "DIV",
  "LI",
  "TD",
  "BLOCKQUOTE",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
]);

function findBlockAncestor(node: Node): Element | null {
  let el: Element | null =
    node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as Element);
  while (el && !BLOCK_TAGS.has(el.tagName)) {
    el = el.parentElement;
  }
  return el;
}

function getOffsetInRoot(
  root: Element,
  container: Node,
  offset: number,
): number {
  const probe = document.createRange();
  probe.selectNodeContents(root);
  probe.setEnd(container, offset);
  return probe.toString().length;
}

/** One sentence that contains the selection (not the whole paragraph). */
function extractSentenceAround(
  text: string,
  selStart: number,
  selEnd: number,
): string {
  const n = text.length;
  if (!n) return "";

  const startIdx = Math.max(0, Math.min(selStart, n));
  const endIdx = Math.max(startIdx, Math.min(selEnd, n));

  let start = 0;
  for (let i = startIdx - 1; i >= 0; i--) {
    const ch = text[i];
    if (ch === "." || ch === "!" || ch === "?") {
      start = i + 1;
      while (start < n && /[\s"'“”‘’]/.test(text[start]!)) {
        start++;
      }
      break;
    }
  }

  let end = n;
  for (let i = endIdx; i < n; i++) {
    const ch = text[i];
    if (ch === "." || ch === "!" || ch === "?") {
      end = i + 1;
      while (end < n && /["'“”‘’]/.test(text[end]!)) {
        end++;
      }
      break;
    }
  }

  const sentence = text.slice(start, end).trim();
  if (sentence.length >= 2) {
    return sentence;
  }
  return text.trim();
}

/** Sentence containing the highlighted range (for flashcard example / translate context). */
export function getSentenceContextFromRange(range: Range): string | null {
  try {
    const block = findBlockAncestor(range.commonAncestorContainer);
    if (!block) return null;
    const text = block.textContent ?? "";
    if (text.trim().length < 2) return null;

    const selStart = getOffsetInRoot(
      block,
      range.startContainer,
      range.startOffset,
    );
    const selEnd = getOffsetInRoot(
      block,
      range.endContainer,
      range.endOffset,
    );
    const sentence = extractSentenceAround(text, selStart, selEnd);
    return sentence.length > 2 ? sentence : null;
  } catch {
    return null;
  }
}
