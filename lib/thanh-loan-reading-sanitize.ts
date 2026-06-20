import {
  PROMO_IMG,
  PROMO_LINK,
  textLooksPromo,
} from "@/lib/thanh-loan-promo-patterns";

const MAX_PROMO_BLOCK_CHARS = 2200;

function isPromoHeading(el: Element): boolean {
  return textLooksPromo(el.textContent ?? "");
}

function isPromoParagraph(el: Element): boolean {
  if (el.tagName !== "P") return false;
  if (textLooksPromo(el.textContent ?? "")) return true;
  if (PROMO_LINK.test(el.innerHTML)) return true;
  return false;
}

function isPromoImage(el: Element): boolean {
  if (el.tagName !== "IMG") return false;
  return PROMO_IMG.test(el.getAttribute("src") ?? "");
}

function isRemovablePromoBlock(el: Element, root: Element): boolean {
  if (el === root) return false;
  if (el.querySelector("h2")) return false;
  const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
  if (!text) return false;
  if (text.length > MAX_PROMO_BLOCK_CHARS) return false;
  if (textLooksPromo(text)) return true;
  if (
    el.querySelector("img") &&
    [...el.querySelectorAll("img")].every(isPromoImage)
  ) {
    return true;
  }
  if (el.querySelector("a[href*='zalo.me']")) return true;
  return false;
}

function promoBlockRoot(el: Element, stopAt: Element): Element | null {
  let node: Element | null = el;
  let best: Element | null = null;
  while (node && node !== stopAt) {
    if (
      (node.tagName === "DIV" || node.tagName === "FIGURE") &&
      isRemovablePromoBlock(node, stopAt)
    ) {
      best = node;
    }
    node = node.parentElement;
  }
  if (best) return best;
  const parent = el.parentElement;
  if (parent && isRemovablePromoBlock(parent, stopAt)) return parent;
  return null;
}

/**
 * Strip Thanh Loan marketing blocks from imported solution HTML.
 * Safe in the browser (DOMParser) — used before render.
 */
export function stripThanhLoanPromoHtml(html: string): string {
  if (!html.trim()) return html;

  const doc =
    typeof DOMParser !== "undefined"
      ? new DOMParser().parseFromString(
          `<div id="tl-root">${html}</div>`,
          "text/html",
        )
      : null;
  if (!doc) return html;

  const root = doc.getElementById("tl-root");
  if (!root) return html;

  const toRemove = new Set<Element>();

  const markPromo = (el: Element) => {
    const block = promoBlockRoot(el, root);
    if (block) toRemove.add(block);
  };

  for (const el of root.querySelectorAll("p strong, p b, p, a[href*='zalo.me']")) {
    if (el.tagName === "A") {
      markPromo(el);
      continue;
    }
    if (isPromoHeading(el)) markPromo(el);
    if (isPromoParagraph(el)) toRemove.add(el);
  }

  for (const img of root.querySelectorAll("img")) {
    if (!isPromoImage(img) && !img.closest("a[href*='zalo.me']")) continue;
    markPromo(img);
  }

  for (const div of root.querySelectorAll("div")) {
    if (isRemovablePromoBlock(div, root)) toRemove.add(div);
  }

  for (const el of toRemove) el.remove();

  for (const div of [...root.querySelectorAll("div")]) {
    if (!div.textContent?.trim() && !div.querySelector("img, table, iframe")) {
      div.remove();
    }
  }

  return root.innerHTML.trim();
}
