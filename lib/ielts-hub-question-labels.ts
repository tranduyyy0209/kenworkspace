
export function uniqueOrderedLabels(labels: Iterable<string>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const label of labels) {
    const trimmed = label.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export function formatCambridgeTestTag(
  cambridgeNumber: number,
  testNumber: number,
): string {
  return `[C${cambridgeNumber}T${testNumber}]`;
}
