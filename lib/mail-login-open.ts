/** Open the floating mail-login popup from anywhere in the app shell. */
export const MAIL_LOGIN_OPEN_EVENT = "kfc:open-mail-login";

export function requestOpenMailLoginPopup(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(MAIL_LOGIN_OPEN_EVENT));
}
