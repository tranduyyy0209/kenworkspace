/** Open writing essay lookup toolbar: Ctrl+/ (Windows/Linux) or ⌘+/ (macOS). */
export function isWritingSelectionLookupShortcut(e: KeyboardEvent): boolean {
  const mod = e.ctrlKey || e.metaKey;
  if (!mod || e.altKey) return false;
  return e.key === "/" || e.code === "Slash";
}

/** Platform-specific label for the current device. */
export function writingSelectionLookupShortcutLabel(): string {
  if (typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.userAgent)) {
    return "⌘/";
  }
  return "Ctrl+/";
}

/** Shown in UI so Windows and macOS shortcuts are both visible. */
export function writingSelectionLookupShortcutHint(): string {
  return "Ctrl+/ · ⌘+/";
}
