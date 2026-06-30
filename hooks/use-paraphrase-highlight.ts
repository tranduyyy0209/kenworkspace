"use client";

import { useEffect } from "react";
import type { RefObject } from "react";

type PhraseEntry = { phrase1: string; phrase2: string };

function findTextRanges(root: HTMLElement, phrase: string): Range[] {
  const ranges: Range[] = [];
  const lower = phrase.toLowerCase();
  if (!lower) return ranges;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const text = (node.textContent ?? "").toLowerCase();
    let idx = text.indexOf(lower);
    while (idx !== -1) {
      const range = document.createRange();
      range.setStart(node, idx);
      range.setEnd(node, idx + phrase.length);
      ranges.push(range);
      idx = text.indexOf(lower, idx + 1);
    }
  }
  return ranges;
}

/**
 * Highlights paraphrase phrase pairs inside the given container
 * using the CSS Custom Highlight API (Chrome 105+).
 * No-ops gracefully in unsupported browsers.
 */
export function useParaphraseHighlight(
  containerRef: RefObject<HTMLElement | null>,
  entries: PhraseEntry[],
) {
  useEffect(() => {
    if (typeof CSS === "undefined" || !("highlights" in CSS)) return;

    const hl = CSS.highlights;

    const container = containerRef.current;
    if (!container || entries.length === 0) {
      hl.delete("para-phrase1");
      hl.delete("para-phrase2");
      return;
    }

    const ranges1: Range[] = [];
    const ranges2: Range[] = [];
    for (const entry of entries) {
      if (entry.phrase1.trim()) ranges1.push(...findTextRanges(container, entry.phrase1.trim()));
      if (entry.phrase2.trim()) ranges2.push(...findTextRanges(container, entry.phrase2.trim()));
    }

    if (ranges1.length) hl.set("para-phrase1", new Highlight(...ranges1));
    else hl.delete("para-phrase1");
    if (ranges2.length) hl.set("para-phrase2", new Highlight(...ranges2));
    else hl.delete("para-phrase2");

    return () => {
      hl.delete("para-phrase1");
      hl.delete("para-phrase2");
    };
  }, [containerRef, entries]);
}
