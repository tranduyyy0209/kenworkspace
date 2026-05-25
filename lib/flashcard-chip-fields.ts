/** One chip per line (commas also split). Used for editable collocation/synonym fields. */
export function parseChipFieldText(text: string): string[] {
  return text
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function formatChipFieldLines(items: string[]): string {
  return items.map((s) => s.trim()).filter(Boolean).join("\n");
}

export function hasChipItems(items: string[] | undefined | null): boolean {
  return (items ?? []).some((s) => s.trim().length > 0);
}
