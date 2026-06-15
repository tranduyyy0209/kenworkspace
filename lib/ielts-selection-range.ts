/** Clone the first range of a selection for later restore (toolbar / shortcuts). */
export function cloneSelectionRange(sel: Selection | null): Range | null {
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
  try {
    return sel.getRangeAt(0).cloneRange();
  } catch {
    return null;
  }
}

export function restoreSelectionRange(range: Range | null): void {
  if (!range) return;
  const sel = window.getSelection();
  if (!sel) return;
  sel.removeAllRanges();
  try {
    sel.addRange(range.cloneRange());
  } catch {
    // ignore stale ranges
  }
}

export function isRangeInsideRoots(
  range: Range,
  roots: Array<HTMLElement | null | undefined>,
): boolean {
  return roots.some((root) => {
    if (!root) return false;
    return (
      root.contains(range.startContainer) || root.contains(range.endContainer)
    );
  });
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"]'));
}

/** Expand double-click selection to a whole word when the browser left a partial token. */
export function expandRangeToWord(range: Range, root: HTMLElement): Range | null {
  const text = root.textContent ?? "";
  if (!text) return null;
  const offsetTo = (node: Node, offset: number): number => {
    try {
      const r = document.createRange();
      r.setStart(root, 0);
      r.setEnd(node, offset);
      return r.toString().length;
    } catch {
      return -1;
    }
  };
  const rawStart = offsetTo(range.startContainer, range.startOffset);
  const rawEnd = offsetTo(range.endContainer, range.endOffset);
  if (rawStart < 0 || rawEnd < 0) return null;
  const isWordChar = (ch: string) => /[\w'-]/.test(ch);
  let start = rawStart;
  let end = rawEnd;
  while (start > 0 && isWordChar(text[start - 1]!)) start--;
  while (end < text.length && isWordChar(text[end]!)) end++;
  if (start >= end) return null;
  try {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let pos = 0;
    let startNode: Text | null = null;
    let startOffset = 0;
    let endNode: Text | null = null;
    let endOffset = 0;
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      const len = node.data.length;
      if (!startNode && pos + len > start) {
        startNode = node;
        startOffset = start - pos;
      }
      if (pos + len >= end) {
        endNode = node;
        endOffset = end - pos;
        break;
      }
      pos += len;
    }
    if (!startNode || !endNode) return null;
    const out = document.createRange();
    out.setStart(startNode, startOffset);
    out.setEnd(endNode, endOffset);
    return out;
  } catch {
    return null;
  }
}
