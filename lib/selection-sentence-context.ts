/** Nearest block-level ancestor text for translate context. */
export function getSentenceContextFromRange(range: Range): string | null {
  try {
    const c = range.commonAncestorContainer;
    let el: Element | null =
      c.nodeType === Node.TEXT_NODE ? c.parentElement : (c as Element);
    const blockTags = new Set([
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
    while (el && !blockTags.has(el.tagName)) el = el.parentElement;
    const txt = el?.textContent?.trim();
    return txt && txt.length > 2 ? txt : null;
  } catch {
    return null;
  }
}
