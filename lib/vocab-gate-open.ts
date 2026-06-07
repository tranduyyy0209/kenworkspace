/** Custom event to open the in-app Word reminder popup (VocabPushGateModal). */
export const VOCAB_GATE_OPEN_EVENT = "kfc:open-vocab-gate";

export function requestOpenVocabGatePopup(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(VOCAB_GATE_OPEN_EVENT));
}
