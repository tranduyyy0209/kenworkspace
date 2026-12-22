import { getSiteUrl } from "@/lib/site-url";

/** Compact popup for read + listen bookmarklet. */
const READ_POPUP_WIDTH = 720;
const READ_POPUP_HEIGHT = 820;

/** Paste into bookmarks bar — opens this page URL in a centered popup. */
export function buildReadListenBookmarkletScript(baseUrl = getSiteUrl()): string {
  const base = baseUrl.replace(/\/$/, "");
  const W = READ_POPUP_WIDTH;
  const H = READ_POPUP_HEIGHT;
  return `(function(){var u=location.href;if(!/^https?:\\/\\//i.test(u)){alert('Open an article page first (http/https).');return;}var url='${base}/read-popup?url='+encodeURIComponent(u);var W=${W},H=${H},L=Math.max(0,Math.round((screen.availWidth-W)/2)),T=Math.max(0,Math.round((screen.availHeight-H)/2));window.open(url,'read_popup','width='+W+',height='+H+',left='+L+',top='+T+',resizable=yes,scrollbars=yes');})();`;
}
