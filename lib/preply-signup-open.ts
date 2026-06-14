/** Open the Preply signup popup from the timeline or elsewhere. */
export const PREPLY_SIGNUP_OPEN_EVENT = "kfc:open-preply-signup";

export function requestOpenPreplySignupPopup(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(PREPLY_SIGNUP_OPEN_EVENT));
}
