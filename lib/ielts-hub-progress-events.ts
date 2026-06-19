export const IELTS_HUB_PROGRESS_EVENT = "ielts-hub-progress-changed";

export function notifyIeltsHubProgressChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(IELTS_HUB_PROGRESS_EVENT));
}
