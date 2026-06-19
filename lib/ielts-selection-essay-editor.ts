/** IELTS writing essay TipTap editors — lookup toolbar is Ctrl+/ only, not mouse selection. */
export function isNodeInsideEssayEditor(node: Node | null | undefined): boolean {
  if (!node) return false;
  const el =
    node.nodeType === Node.TEXT_NODE
      ? (node as Text).parentElement
      : (node as Element | null);
  return Boolean(el?.closest(".tiptap-notes-editor-wrap"));
}

export function isRangeInsideEssayEditor(range: Range): boolean {
  return (
    isNodeInsideEssayEditor(range.startContainer) ||
    isNodeInsideEssayEditor(range.endContainer)
  );
}
