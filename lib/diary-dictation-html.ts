/** Escape plain text for safe HTML paragraph insertion. */
export function escapeDiaryPlainText(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function isEmptyDiaryHtml(html: string): boolean {
  const t = html.trim();
  if (!t) return true;
  const text = t
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, "")
    .trim();
  return text.length === 0;
}

export function diaryPlainTextToParagraphHtml(plainText: string): string {
  const trimmed = plainText.trim();
  if (!trimmed) return "";

  return trimmed
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escapeDiaryPlainText(p)}</p>`)
    .join("");
}

/** @deprecated Prefer insertDictationInTipTap; kept for callers without editor ref. */
export function appendDictationToDiaryHtml(html: string, plainText: string): string {
  const trimmed = plainText.trim();
  if (!trimmed) return html;

  if (isEmptyDiaryHtml(html)) {
    return diaryPlainTextToParagraphHtml(trimmed);
  }

  return `${html.trimEnd()}${diaryPlainTextToParagraphHtml(trimmed)}`;
}
