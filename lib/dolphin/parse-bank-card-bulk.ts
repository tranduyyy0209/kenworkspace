import { normalizeCardPoolLine } from "@/lib/dolphin/card-pool-db";

export type ParsedBankCardEntry = {
  line: string;
  displayName?: string;
};

/** One line: `card|MM/YY|cvv`, optional `name|card|MM/YY|cvv`, or `card digits  cvv MM/YY`. */
export function parseBankCardPasteLine(raw: string): ParsedBankCardEntry | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const parts = trimmed
    .split(/\s*\|\s*/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  if (parts.length >= 3) {
    if (parts.length === 3) {
      const line = normalizeCardPoolLine(parts.join("|"));
      return line ? { line } : null;
    }

    const cardParts = parts.slice(-3);
    const nameParts = parts.slice(0, -3);
    const line = normalizeCardPoolLine(cardParts.join("|"));
    if (!line) return null;

    const displayName = nameParts.join(" | ").trim();
    return displayName ? { line, displayName } : { line };
  }

  const expiryMatch = trimmed.match(/(\d{2}\/\d{2})\s*$/);
  if (!expiryMatch) return null;
  const expiry = expiryMatch[1]!;
  const beforeExpiry = trimmed.slice(0, expiryMatch.index).trim();
  const cvvMatch = beforeExpiry.match(/(\d{3,4})\s*$/);
  if (!cvvMatch) return null;
  const cvv = cvvMatch[1]!;
  const cardDigits = beforeExpiry.slice(0, cvvMatch.index).trim().replace(/\s+/g, "");
  if (cardDigits.length < 13 || cardDigits.length > 19) return null;
  const line = normalizeCardPoolLine(`${cardDigits}|${expiry}|${cvv}`);
  return line ? { line } : null;
}

export function parseBankCardBulkText(text: string): ParsedBankCardEntry[] {
  const byLine = new Map<string, ParsedBankCardEntry>();
  for (const rawLine of text.split(/\r?\n/)) {
    const entry = parseBankCardPasteLine(rawLine);
    if (!entry) continue;
    byLine.set(entry.line, entry);
  }
  return [...byLine.values()];
}
