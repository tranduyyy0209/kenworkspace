/** Open writing essay lookup toolbar: Ctrl+/ (Windows/Linux) or ⌘+/ (macOS). */
export function isWritingSelectionLookupShortcut(e: KeyboardEvent): boolean {
  const mod = e.ctrlKey || e.metaKey;
  if (!mod || e.altKey) return false;
  return e.key === "/" || e.code === "Slash";
}
