/** Open selection note / comment UI: Ctrl+I (Windows/Linux) or ⌘+I (macOS). */
export function isIeltsSelectionNoteShortcut(e: KeyboardEvent): boolean {
  return (
    (e.ctrlKey || e.metaKey) &&
    !e.altKey &&
    !e.shiftKey &&
    (e.key === "i" || e.key === "I")
  );
}

export function ieltsSelectionNoteShortcutLabel(): string {
  if (
    typeof navigator !== "undefined" &&
    /Mac|iPhone|iPad|iPod/.test(navigator.userAgent)
  ) {
    return "⌘+I";
  }
  return "Ctrl+I";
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
