/** Open selection note / comment UI: Ctrl+U (Windows/Linux) or ⌘+U (macOS). */
export function isIeltsSelectionNoteShortcut(e: KeyboardEvent): boolean {
  return (
    (e.ctrlKey || e.metaKey) &&
    !e.altKey &&
    !e.shiftKey &&
    (e.key === "u" || e.key === "U")
  );
}

export function ieltsSelectionNoteShortcutLabel(): string {
  if (
    typeof navigator !== "undefined" &&
    /Mac|iPhone|iPad|iPod/.test(navigator.userAgent)
  ) {
    return "⌘+U";
  }
  return "Ctrl+U";
}

/** Shown in UI so Windows and macOS shortcuts are both visible. */
export function ieltsSelectionNoteShortcutHint(): string {
  return "Ctrl+U · ⌘+U";
}

/** Skip note shortcut in plain form fields (not essay TipTap editors). */
export function shouldIgnoreIeltsSelectionNoteShortcut(
  target: EventTarget | null,
): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return false;
}
