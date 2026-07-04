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

/** Word token chars for selection snap (Latin + Vietnamese + digits). */
function isWordChar(ch: string): boolean {
  return /[\p{L}\p{N}'-]/u.test(ch);
}

/** Expand selection to whole word boundaries at both ends (partial drag → full token). */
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
  let start = rawStart;
  let end = rawEnd;
  // Only pull in the preceding word if the raw selection already starts inside
  // it (splitting the word). If the selection starts at/after a boundary (e.g.
  // right on the space before the next word), the preceding word wasn't
  // actually touched and must not be swept in.
  if (start < text.length && isWordChar(text[start]!)) {
    while (start > 0 && isWordChar(text[start - 1]!)) start--;
  }
  // Symmetric guard for the trailing edge: only extend into the following word
  // if the last character actually selected is itself a word char (selection
  // ends mid-word), not when it merely borders an untouched next word.
  if (end > 0 && isWordChar(text[end - 1]!)) {
    while (end < text.length && isWordChar(text[end]!)) end++;
  }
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

/**
 * Snap the current selection to full word boundaries inside `root` and update
 * the browser selection highlight (mouseup lookup flows).
 */
export function applyWordExpandedSelection(
  root: HTMLElement,
  sel: Selection | null = typeof window !== "undefined"
    ? window.getSelection()
    : null,
): { range: Range; text: string } | null {
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
  const original = sel.getRangeAt(0);
  if (
    !root.contains(original.startContainer) &&
    !root.contains(original.endContainer)
  ) {
    return null;
  }
  const expanded = expandRangeToWord(original, root);
  const range = expanded ?? original;
  sel.removeAllRanges();
  try {
    sel.addRange(range);
  } catch {
    return null;
  }
  const text = sel.toString().trim();
  if (!text) return null;
  return { range, text };
}
