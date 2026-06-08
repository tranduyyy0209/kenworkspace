import { getSiteUrl } from "@/lib/site-url";

/** Compact popup for read + listen bookmarklet. */
export const READ_POPUP_WIDTH = 720;
export const READ_POPUP_HEIGHT = 820;

export function readPopupWindowFeatures(
  width = READ_POPUP_WIDTH,
  height = READ_POPUP_HEIGHT,
): string {
  if (typeof window === "undefined") {
    return `width=${width},height=${height},resizable=yes,scrollbars=yes`;
  }
  const left = Math.max(0, Math.round((window.screen.availWidth - width) / 2));
  const top = Math.max(0, Math.round((window.screen.availHeight - height) / 2));
  return `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`;
}

/** Paste into bookmarks bar — opens this page URL in a centered popup. */
export function buildReadListenBookmarkletScript(baseUrl = getSiteUrl()): string {
  const base = baseUrl.replace(/\/$/, "");
  const W = READ_POPUP_WIDTH;
  const H = READ_POPUP_HEIGHT;
  return `(function(){var u=location.href;if(!/^https?:\\/\\//i.test(u)){alert('Open an article page first (http/https).');return;}var url='${base}/read-popup?url='+encodeURIComponent(u);var W=${W},H=${H},L=Math.max(0,Math.round((screen.availWidth-W)/2)),T=Math.max(0,Math.round((screen.availHeight-H)/2));window.open(url,'read_popup','width='+W+',height='+H+',left='+L+',top='+T+',resizable=yes,scrollbars=yes');})();`;
}

/** Full `javascript:…` href for drag-to-bookmarks. */
export function buildReadListenBookmarklet(baseUrl = getSiteUrl()): string {
  return `javascript:${buildReadListenBookmarkletScript(baseUrl)}`;
}
