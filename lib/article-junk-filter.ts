/** Strip ads, promos, and sidebar junk from Readability HTML before read/TTS. */

const REMOVE_SELECTORS = [
  "aside",
  "nav",
  "footer",
  "form",
  "iframe",
  "video",
  "audio",
  "script",
  "style",
  "noscript",
  "button",
  "[role='banner']",
  "[role='navigation']",
  "[role='complementary']",
  "[role='contentinfo']",
  "[aria-label*='advertisement' i]",
  "[class*='advert' i]",
  "[class*='newsletter' i]",
  "[class*='promo' i]",
  "[class*='related' i]",
  "[class*='share' i]",
  "[class*='social' i]",
  "[class*='comment' i]",
  "[id*='comment' i]",
  "[class*='subscribe' i]",
  "[class*='signup' i]",
  "[class*='cookie' i]",
  "[data-ad]",
  "[data-advertisement]",
];

const JUNK_LINE_PATTERNS: RegExp[] = [
  /^\s*subscribe\s/i,
  /newsletter/i,
  /sign[\s-]*up\s*(for|to|and)/i,
  /^(related|more)\s+(stories|articles|reading|from)/i,
  /^advertisement$/i,
  /^sponsored(\s+content)?$/i,
  /^promoted(\s+content)?$/i,
  /cookie(s)?\s+(policy|preferences|notice)/i,
  /^accept\s+(all\s+)?cookies/i,
  /^share\s+(this|on|via|article)/i,
  /^follow\s+us/i,
  /^read\s+more\b/i,
  /^see\s+also\b/i,
  /^watch\s*:/i,
  /^video\s*:/i,
  /^photo\s*:/i,
  /^image\s*:/i,
  /^credit\s*:/i,
  /^photograph(y)?\s*:/i,
  /^illustration\s*:/i,
  /^source\s*:/i,
  /^(click|tap)\s+here\b/i,
  /^(support|donate)\s+(our|independent)/i,
  /^join\s+the\s+conversation/i,
  /^comments?\s*(\(\d+\))?\s*$/i,
  /^editor'?s?\s+note/i,
  /^(updated|published|posted)\s*:/i,
  /^\s*\d+\s*(min|minute)s?\s+read\s*$/i,
  /^skip\s+to\s+/i,
  /^enable\s+javascript/i,
  /^sign\s+in\s+to\s+/i,
  /^log\s+in\s+to\s+/i,
  /^register\s+for\s+free/i,
  /^get\s+our\s+free\s+/i,
  /^download\s+the\s+app/i,
  /^listen\s+to\s+this\s+article/i,
  /^audio\s+version/i,
  /^explore\s+more\s+on/i,
  /^popular\s+(stories|articles)/i,
  /^trending\s+now/i,
  /^recommended\s+for\s+you/i,
  /^you\s+may\s+also\s+like/i,
  /^more\s+from\s+/i,
  /^tags?\s*:/i,
  /^topics?\s*:/i,
  /^filed\s+under/i,
  /^about\s+the\s+author/i,
  /^meet\s+the\s+author/i,
  /^disclosure\s*:/i,
  /^correction\s*:/i,
];

const TEXT_BLOCK_SELECTOR = "p, li, h2, h3, h4, blockquote, figcaption, td";

function normalizeText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function isJunkLine(text: string): boolean {
  const t = normalizeText(text);
  if (!t || t.length < 3) return true;
  if (t.length <= 120 && JUNK_LINE_PATTERNS.some((re) => re.test(t))) return true;
  if (
    t.length <= 80 &&
    t === t.toUpperCase() &&
    /SUBSCRIBE|NEWSLETTER|SPONSORED|ADVERT|COOKIE|PROMO/.test(t)
  ) {
    return true;
  }
  return false;
}

function isLinkFarmBlock(el: Element): boolean {
  const text = normalizeText(el.textContent ?? "");
  if (!text || text.length > 280) return false;
  const links = el.querySelectorAll("a");
  if (links.length === 0) return false;
  const linkChars = Array.from(links).reduce(
    (n, a) => n + normalizeText(a.textContent ?? "").length,
    0,
  );
  if (links.length >= 2 && linkChars / Math.max(text.length, 1) >= 0.55) {
    return true;
  }
  if (links.length === 1 && text.length < 48 && /^read more|^see all|^view all/i.test(text)) {
    return true;
  }
  return false;
}

function isRelatedLinksList(list: Element): boolean {
  const items = list.querySelectorAll(":scope > li");
  if (items.length < 2) return false;
  const text = normalizeText(list.textContent ?? "");
  if (/related|more stories|read more|popular|recommended|you may/i.test(text)) {
    return true;
  }
  let linkHeavy = 0;
  for (const li of items) {
    if (li.querySelector("a") && normalizeText(li.textContent ?? "").length < 160) {
      linkHeavy += 1;
    }
  }
  return linkHeavy >= Math.max(2, Math.ceil(items.length * 0.75));
}

function stripJunkFromContainer(container: HTMLElement): number {
  let removed = 0;

  for (const sel of REMOVE_SELECTORS) {
    container.querySelectorAll(sel).forEach((el) => {
      el.remove();
      removed += 1;
    });
  }

  container.querySelectorAll("figure, picture, img").forEach((el) => {
    el.remove();
    removed += 1;
  });

  container.querySelectorAll("ul, ol").forEach((list) => {
    if (isRelatedLinksList(list)) {
      list.remove();
      removed += 1;
    }
  });

  for (const el of [...container.querySelectorAll(TEXT_BLOCK_SELECTOR)]) {
    const text = normalizeText(el.textContent ?? "");
    if (isJunkLine(text) || isLinkFarmBlock(el)) {
      el.remove();
      removed += 1;
    }
  }

  container.querySelectorAll("div").forEach((div) => {
    const text = normalizeText(div.textContent ?? "");
    if (!text) {
      div.remove();
      removed += 1;
      return;
    }
    if (
      div.children.length === 0 &&
      text.length < 200 &&
      (isJunkLine(text) || isLinkFarmBlock(div))
    ) {
      div.remove();
      removed += 1;
    }
  });

  return removed;
}

async function parseArticleRoot(
  html: string,
): Promise<{ container: HTMLElement; cleanup?: () => void }> {
  const wrapped = `<div id="__article_root__">${html}</div>`;

  if (typeof DOMParser !== "undefined") {
    const doc = new DOMParser().parseFromString(wrapped, "text/html");
    const container = doc.getElementById("__article_root__");
    if (!container) throw new Error("parse failed");
    return { container };
  }

  // linkedom on the server: jsdom crashes Netlify functions.
  const { parseHTML } = await import("linkedom");
  const doc = parseHTML(`<!DOCTYPE html><html><body>${wrapped}</body></html>`).document as unknown as Document;
  const container = doc.getElementById("__article_root__");
  if (!container) throw new Error("parse failed");
  return { container };
}

export type SanitizedArticleHtml = {
  html: string;
  textContent: string;
  removedBlocks: number;
};

/** Remove promo/related/ad blocks from extracted article HTML. */
export async function sanitizeArticleHtml(
  html: string,
): Promise<SanitizedArticleHtml> {
  const trimmed = html.trim();
  if (!trimmed) {
    return { html: "", textContent: "", removedBlocks: 0 };
  }

  const { container, cleanup } = await parseArticleRoot(trimmed);
  try {
    const removedBlocks = stripJunkFromContainer(container);
    const outHtml = container.innerHTML.trim();
    const textContent = normalizeText(container.textContent ?? "");
    return { html: outHtml, textContent, removedBlocks };
  } finally {
    cleanup?.();
  }
}

export async function sanitizeArticlePayload<T extends { content: string; textContent: string }>(
  article: T,
): Promise<T & { junkBlocksRemoved?: number }> {
  const { html, textContent, removedBlocks } = await sanitizeArticleHtml(
    article.content,
  );
  if (!textContent || textContent.length < 80) {
    return { ...article, junkBlocksRemoved: removedBlocks };
  }
  return {
    ...article,
    content: html,
    textContent,
    junkBlocksRemoved: removedBlocks,
  };
}
