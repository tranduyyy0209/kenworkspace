/**
 * Node/JSDOM variant of lib/thanh-loan-reading-sanitize.ts
 */
import { JSDOM } from "jsdom";
import {
  PROMO_IMG,
  PROMO_LINK,
  normText,
  textLooksPromo,
} from "./thanh-loan-promo-patterns.mjs";

const MAX_PROMO_BLOCK_CHARS = 2200;

function isPromoHeading(el) {
  return textLooksPromo(el.textContent ?? "");
}

function isPromoParagraph(el) {
  if (el.tagName !== "P") return false;
  const text = el.textContent ?? "";
  if (textLooksPromo(text)) return true;
  if (PROMO_LINK.test(el.innerHTML)) return true;
  return false;
}

function isPromoImage(el) {
  if (el.tagName !== "IMG") return false;
  return PROMO_IMG.test(el.getAttribute("src") ?? "");
}

function isRemovablePromoBlock(el, root) {
  if (el === root) return false;
  if (el.querySelector("h2")) return false;
  const text = normText(el.textContent ?? "");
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

function promoBlockRoot(el, stopAt) {
  let node = el;
  let best = null;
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

export function stripThanhLoanPromoHtml(html) {
  if (!html?.trim()) return html;

  const doc = new JSDOM(`<div id="tl-root">${html}</div>`).window.document;
  const root = doc.getElementById("tl-root");
  if (!root) return html;

  const toRemove = new Set();

  const markPromo = (el) => {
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

  // Second pass: nested promo wrappers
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
