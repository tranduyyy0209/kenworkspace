/** Client-side timing for in-app Word reminder popups (matches server 15 min pass delay). */
export const VOCAB_GATE_IN_APP_INTERVAL_MS = 15 * 60 * 1000;

const DISMISS_UNTIL_KEY = "vocab_gate_dismiss_until_v1";

export function vocabGateDismissUntilMs(): number | null {
  if (typeof sessionStorage === "undefined") return null;
  const raw = sessionStorage.getItem(DISMISS_UNTIL_KEY);
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/** Snooze auto-popup until the next 15-minute slot after dismiss without passing. */
export function snoozeVocabGatePopup(ms = VOCAB_GATE_IN_APP_INTERVAL_MS): void {
  if (typeof sessionStorage === "undefined") return;
  sessionStorage.setItem(DISMISS_UNTIL_KEY, String(Date.now() + ms));
}

export function clearVocabGatePopupSnooze(): void {
  if (typeof sessionStorage === "undefined") return;
  sessionStorage.removeItem(DISMISS_UNTIL_KEY);
}

export function isVocabGatePopupSnoozed(): boolean {
  const until = vocabGateDismissUntilMs();
  return until !== null && Date.now() < until;
}
