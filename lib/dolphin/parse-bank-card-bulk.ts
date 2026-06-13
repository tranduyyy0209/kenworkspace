/** One pool entry: `card|MM/YY|cvv` or `name|card|MM/YY|cvv`. */
export function parseBulkCardEntry(
  raw: string,
): { line: string; displayName?: string } | null {
  const trimmed = raw.replace(/\s+/g, " ").trim();
  if (!trimmed) return null;

  const parts = trimmed.split("|").map((s) => s.trim()).filter(Boolean);
  if (parts.length === 3) {
    return { line: parts.join("|") };
  }
  if (parts.length >= 4) {
    const exp = parts[parts.length - 2]!;
    const cvv = parts[parts.length - 1]!;
    const card = parts[parts.length - 3]!;
    const name = parts.slice(0, -3).join("|").trim();
    if (card && exp && cvv) {
      return {
        line: `${card}|${exp}|${cvv}`,
        displayName: name || undefined,
      };
    }
  }
  return null;
}

export function parseBulkCardPaste(
  text: string,
): { line: string; displayName?: string }[] {
  const byLine = new Map<string, { line: string; displayName?: string }>();
  for (const raw of text.split(/\n/)) {
    const entry = parseBulkCardEntry(raw);
    if (!entry) continue;
    byLine.set(entry.line, entry);
  }
  return [...byLine.values()];
}
