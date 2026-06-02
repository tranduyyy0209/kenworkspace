import { getSiteUrl } from "@/lib/site-url";

/** Popup size — wide/tall enough for full Add vocab UI. */
export const VOCAB_ADD_POPUP_WIDTH = 920;
export const VOCAB_ADD_POPUP_HEIGHT = 980;

/** Centered `window.open` feature string. */
export function vocabAddPopupWindowFeatures(
  width = VOCAB_ADD_POPUP_WIDTH,
  height = VOCAB_ADD_POPUP_HEIGHT,
): string {
  if (typeof window === "undefined") {
    return `width=${width},height=${height},resizable=yes,scrollbars=yes`;
  }
  const left = Math.max(0, Math.round((window.screen.availWidth - width) / 2));
  const top = Math.max(0, Math.round((window.screen.availHeight - height) / 2));
  return `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`;
}

/** Bookmarklet-only feature string (no `window` at parse time). */
export function vocabAddPopupWindowFeaturesForBookmarklet(
  width = VOCAB_ADD_POPUP_WIDTH,
  height = VOCAB_ADD_POPUP_HEIGHT,
): string {
  const left = Math.max(
    0,
    Math.round(
      ((typeof screen !== "undefined" ? screen.availWidth : 1440) - width) / 2,
    ),
  );
  const top = Math.max(
    0,
    Math.round(
      ((typeof screen !== "undefined" ? screen.availHeight : 900) - height) / 2,
    ),
  );
  return `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`;
}

const BLOCK_TAGS = [
  "P",
  "DIV",
  "LI",
  "TD",
  "BLOCKQUOTE",
  "H1",
  "H2",
  "H3",
] as const;

/** Sentence/paragraph context around the current selection (max 300 chars). */
export function selectionContextFromDocument(
  sel: Selection | null = typeof window !== "undefined"
    ? window.getSelection()
    : null,
): string {
  if (!sel?.rangeCount) return "";
  try {
    const r = sel.getRangeAt(0);
    const c = r.commonAncestorContainer;
    let el: HTMLElement | null =
      c.nodeType === 3 ? c.parentElement : (c as HTMLElement);
    while (el && !BLOCK_TAGS.includes(el.tagName as (typeof BLOCK_TAGS)[number])) {
      el = el.parentElement;
    }
    return (el?.textContent ?? "").trim().slice(0, 300);
  } catch {
    return "";
  }
}

export function selectedWordFromDocument(
  sel: Selection | null = typeof window !== "undefined"
    ? window.getSelection()
    : null,
): string {
  return sel?.toString().trim() ?? "";
}

/** Open Add vocab popup (same UI as in-app AddFlashcardModal). */
export function openVocabAddPopup(
  word: string,
  context?: string,
  baseUrl = getSiteUrl(),
): Window | null {
  const w = word.trim();
  if (!w) return null;
  const base = baseUrl.replace(/\/$/, "");
  const params = new URLSearchParams();
  params.set("word", w);
  const ctx = (context ?? "").trim().slice(0, 300);
  if (ctx) params.set("context", ctx);
  params.set("ui", "v2");
  const url = `${base}/define-popup?${params.toString()}`;
  return window.open(url, "vocab_popup", vocabAddPopupWindowFeatures());
}

/** Bookmarklet body (no imports — paste into bookmarks bar). */
export function buildVocabBookmarkletScript(baseUrl = getSiteUrl()): string {
  const base = baseUrl.replace(/\/$/, "");
  const W = VOCAB_ADD_POPUP_WIDTH;
  const H = VOCAB_ADD_POPUP_HEIGHT;
  return `(function(){var sel=window.getSelection();var w=sel?sel.toString().trim():'';if(!w){alert('Select a word first');return;}var ctx='';try{var r=sel.getRangeAt(0);var c=r.commonAncestorContainer;var el=c.nodeType===3?c.parentElement:c;var bt=['P','DIV','LI','TD','BLOCKQUOTE','H1','H2','H3'];while(el&&bt.indexOf(el.tagName)<0)el=el.parentElement;ctx=el?(el.textContent||'').trim().slice(0,300):'';}catch(e){}var p=new URLSearchParams();p.set('word',w);if(ctx)p.set('context',ctx);p.set('ui','v2');var url='${base}/define-popup?'+p.toString();var W=${W},H=${H},L=Math.max(0,Math.round((screen.availWidth-W)/2)),T=Math.max(0,Math.round((screen.availHeight-H)/2));window.open(url,'vocab_popup','width='+W+',height='+H+',left='+L+',top='+T+',resizable=yes,scrollbars=yes');})();`;
}
