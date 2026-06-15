import { normalizeCardPoolLine } from "@/lib/dolphin/card-pool-db";

export type ParsedBankCardEntry = {
  line: string;
  displayName?: string;
};

/** One line: `card|MM/YY|cvv` or optional `name|card|MM/YY|cvv`. */
export function parseBankCardPasteLine(raw: string): ParsedBankCardEntry | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const parts = trimmed
    .split(/\s*\|\s*/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  if (parts.length < 3) return null;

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

export function parseBankCardBulkText(text: string): ParsedBankCardEntry[] {
  const byLine = new Map<string, ParsedBankCardEntry>();
  for (const rawLine of text.split(/\r?\n/)) {
    const entry = parseBankCardPasteLine(rawLine);
    if (!entry) continue;
    byLine.set(entry.line, entry);
  }
  return [...byLine.values()];
}
