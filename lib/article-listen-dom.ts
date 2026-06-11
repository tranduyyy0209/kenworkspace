import { plainTextForSpeech } from "@/lib/english-speech";
import { splitArticleSentences } from "@/lib/article-tts-text";

export const ARTICLE_LISTEN_BLOCK_SELECTOR =
  "p, li, blockquote, h2, h3, h4, td";

export function normalizeArticleListenText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export type ArticleListenPlan = {
  titleSentences: string[];
  bodySentences: string[];
  bodyText: string;
  speechText: string;
  allSentences: string[];
};

function collectBlocks(root: ParentNode): Element[] {
  const blocks = root.querySelectorAll(ARTICLE_LISTEN_BLOCK_SELECTOR);
  return Array.from(blocks).filter((block) => {
    if (block.closest("figcaption")) return false;
    if (block.closest("aside")) return false;
    return Boolean(normalizeArticleListenText(block.textContent ?? ""));
  });
}

/** One canonical sentence list from visible article blocks (matches highlight + TTS body). */
export function buildArticleListenPlan(
  root: ParentNode | null,
  title: string,
): ArticleListenPlan | null {
  if (!root) return null;

  const titleSentences = splitArticleSentences(plainTextForSpeech(title));
  const blockTexts: string[] = [];
  const bodySentences: string[] = [];

  for (const block of collectBlocks(root)) {
    const blockText = normalizeArticleListenText(block.textContent ?? "");
    if (!blockText) continue;
    blockTexts.push(blockText);
    bodySentences.push(...splitArticleSentences(blockText));
  }

  if (!titleSentences.length && !bodySentences.length) return null;

  const bodyText = blockTexts.join(" ");
  const titleSpeech = titleSentences.join(" ");
  const speechText = [titleSpeech, bodyText].filter(Boolean).join(". ");
  const allSentences = [...titleSentences, ...bodySentences];

  return {
    titleSentences,
    bodySentences,
    bodyText,
    speechText,
    allSentences,
  };
}

export function buildArticleListenPlanFromHtml(
  html: string,
  title: string,
): ArticleListenPlan | null {
  if (typeof document === "undefined") return null;
  const doc = new DOMParser().parseFromString(html, "text/html");
  const container = doc.createElement("div");
  container.innerHTML = html;
  return buildArticleListenPlan(container, title);
}

/**
 * DOM plan wins when the body is mounted (highlights match the page). While the
 * body ref is still empty on first paint, fall back to parsed HTML so TTS does
 * not synthesize title-only audio (~10s) before ArticleReadBody hydrates.
 */
export function resolveArticleListenPlan(
  root: ParentNode | null,
  title: string,
  html: string,
): ArticleListenPlan | null {
  const fromHtml = html.trim()
    ? buildArticleListenPlanFromHtml(html, title)
    : null;
  const fromDom = buildArticleListenPlan(root, title);

  if (fromDom?.bodySentences.length) return fromDom;
  if (fromHtml?.speechText?.trim()) return fromHtml;
  if (fromDom?.speechText?.trim()) return fromDom;
  return fromHtml;
}

function replaceBlockWithSentenceSpans(
  block: HTMLElement,
  startIndex: number,
): number {
  const blockText = normalizeArticleListenText(block.textContent ?? "");
  const parts = splitArticleSentences(blockText);
  if (!parts.length) return startIndex;

  block.replaceChildren();
  for (let i = 0; i < parts.length; i++) {
    const span = document.createElement("span");
    span.dataset.articleSidx = String(startIndex + i);
    span.className = "article-listen-sentence";
    span.textContent = parts[i]!;
    block.appendChild(span);
    if (i < parts.length - 1) {
      block.appendChild(document.createTextNode(" "));
    }
  }
  return startIndex + parts.length;
}

/** Count injected sentence spans (0 if none). */
export function countArticleListenMarkers(root: ParentNode | null): number {
  if (!root) return 0;
  return root.querySelectorAll("[data-article-sidx]").length;
}

/** Wrap each block's sentences in highlight spans; returns sentences injected. */
export function injectArticleListenMarkers(
  root: HTMLElement | null,
  _bodySentences?: string[],
): number {
  if (!root) return 0;

  let idx = 0;
  let injected = 0;
  for (const block of collectBlocks(root)) {
    if (block.querySelector("[data-article-sidx]")) {
      const blockText = normalizeArticleListenText(block.textContent ?? "");
      const parts = splitArticleSentences(blockText);
      idx += parts.length;
      continue;
    }
    const blockText = normalizeArticleListenText(block.textContent ?? "");
    if (!blockText) continue;

    const parts = splitArticleSentences(blockText);
    if (!parts.length) continue;

    const before = idx;
    idx = replaceBlockWithSentenceSpans(block as HTMLElement, idx);
    injected += idx - before;
  }
  return injected;
}

export function setActiveArticleListenSentence(
  activeIndex: number,
  root?: ParentNode | null,
  options?: { autoScroll?: boolean },
): void {
  const scope = root ?? document;
  scope
    .querySelectorAll<HTMLElement>(".article-listen-sentence.is-active")
    .forEach((el) => {
      el.classList.remove("is-active");
    });
  if (activeIndex < 0) return;
  const el = scope.querySelector<HTMLElement>(
    `[data-article-sidx="${activeIndex}"]`,
  );
  if (!el) return;
  el.classList.add("is-active");
  if (options?.autoScroll === false) return;

  const rect = el.getBoundingClientRect();
  const vh = window.innerHeight || document.documentElement.clientHeight;
  const fullyOffScreen = rect.bottom < 0 || rect.top > vh;
  if (fullyOffScreen) {
    el.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
}
