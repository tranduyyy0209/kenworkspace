/** Scroll passage to a pre-rendered evidence highlight or fall back to text search. */
export function scrollPassageToEvidenceQuote(
  container: HTMLElement | null,
  quotes: string[],
  questionNumber?: number,
): boolean {
  if (!container) return false;

  if (questionNumber != null) {
    const mark = container.querySelector<HTMLElement>(
      `#reading-evidence-${questionNumber}`,
    );
    if (mark) {
      mark.scrollIntoView({ behavior: "smooth", block: "center" });
      mark.classList.add("transcript-answer-active");
      window.setTimeout(() => {
        mark.classList.remove("transcript-answer-active");
      }, 2400);
      return true;
    }
  }

  if (quotes.length === 0) return false;

  for (const quote of quotes) {
    const needle = quote.trim();
    if (needle.length < 8) continue;
    const probe = needle.slice(0, Math.min(needle.length, 48)).toLowerCase();

    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode() as Text | null;
    while (node) {
      const content = node.textContent ?? "";
      const idx = content.toLowerCase().indexOf(probe);
      if (idx >= 0) {
        const range = document.createRange();
        range.setStart(node, idx);
        range.setEnd(
          node,
          Math.min(content.length, idx + Math.min(needle.length, 96)),
        );
        const rect = range.getBoundingClientRect();
        const containerRect = container.getBoundingClientRect();
        container.scrollTop +=
          rect.top - containerRect.top - container.clientHeight * 0.28;
        return true;
      }
      node = walker.nextNode() as Text | null;
    }
  }

  return false;
}
