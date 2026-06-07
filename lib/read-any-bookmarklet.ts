import { getSiteUrl } from "@/lib/site-url";

export const READ_ANY_POPUP_WIDTH = 1120;
export const READ_ANY_POPUP_HEIGHT = 920;

export function readAnyPopupWindowFeatures(
  width = READ_ANY_POPUP_WIDTH,
  height = READ_ANY_POPUP_HEIGHT,
): string {
  if (typeof window === "undefined") {
    return `width=${width},height=${height},resizable=yes,scrollbars=yes`;
  }
  const left = Math.max(0, Math.round((window.screen.availWidth - width) / 2));
  const top = Math.max(0, Math.round((window.screen.availHeight - height) / 2));
  return `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`;
}

export function readAnyPopupWindowFeaturesForBookmarklet(
  width = READ_ANY_POPUP_WIDTH,
  height = READ_ANY_POPUP_HEIGHT,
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

/** Bookmarklet: open current page in Ken read-any + listen view. */
export function buildReadAnyBookmarkletScript(baseUrl = getSiteUrl()): string {
  const base = baseUrl.replace(/\/$/, "");
  const W = READ_ANY_POPUP_WIDTH;
  const H = READ_ANY_POPUP_HEIGHT;
  return `(function(){var u=location.href;if(!/^https?:\\/\\//i.test(u)){alert('Open a normal web article first (http/https).');return;}var url='${base}/read-any?url='+encodeURIComponent(u);var W=${W},H=${H},L=Math.max(0,Math.round((screen.availWidth-W)/2)),T=Math.max(0,Math.round((screen.availHeight-H)/2));window.open(url,'read_any_popup','width='+W+',height='+H+',left='+L+',top='+T+',resizable=yes,scrollbars=yes');})();`;
}
