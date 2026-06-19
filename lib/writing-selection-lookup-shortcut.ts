/** Open writing essay lookup toolbar: Ctrl+/ (Windows/Linux) or ⌘+/ (macOS). */
export function isWritingSelectionLookupShortcut(e: KeyboardEvent): boolean {
  return (e.ctrlKey || e.metaKey) && !e.altKey && e.key === "/";
}

export function writingSelectionLookupShortcutLabel(): string {
  if (typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.userAgent)) {
    return "⌘/";
  }
  return "Ctrl+/";
}
