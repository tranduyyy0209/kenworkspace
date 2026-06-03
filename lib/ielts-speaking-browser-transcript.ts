/** Heuristics for Chrome Web Speech output (often drops words or returns punctuation only). */

export function englishWordCount(text: string): number {
  return text.split(/\s+/).filter((w) => /[a-zA-Z]{2,}/.test(w)).length;
}

export function isWeakBrowserTranscript(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  if (englishWordCount(t) < 2) return true;
  if (/^[,.\-!?…\s]+$/.test(t)) return true;
  if (t.length <= 3 && !/[a-zA-Z]{2,}/.test(t)) return true;
  return false;
}
