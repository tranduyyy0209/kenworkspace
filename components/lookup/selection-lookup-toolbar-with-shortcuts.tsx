"use client";

import { SelectionLookupToolbar } from "@/components/lookup/selection-lookup-toolbar";
import { useSelectionLookupStackControls } from "@/hooks/use-selection-lookup-stack-controls";
import type { SelectionLookupShortcutActions } from "@/hooks/use-selection-lookup-shortcuts";

type Props = {
  word?: string;
  showHighlight?: boolean;
  hasHighlightId?: boolean;
  onLookup: () => void;
  onAdd: () => void;
  onHighlight?: () => void;
  onUnhighlight?: () => void;
};

/** Pill toolbar with H/F/L/M shortcuts — must render inside lookup stack drag provider. */
export function SelectionLookupToolbarWithShortcuts({
  word,
  showHighlight,
  hasHighlightId,
  onLookup,
  onAdd,
  onHighlight,
  onUnhighlight,
}: Props) {
  const actions: SelectionLookupShortcutActions = {
    onLookup,
    onFlashcard: onAdd,
    onHighlight,
    onUnhighlight: hasHighlightId ? onUnhighlight : undefined,
  };

  const { moveMode } = useSelectionLookupStackControls(true, actions);

  return (
    <SelectionLookupToolbar
      word={word}
      showHighlight={showHighlight}
      hasHighlightId={hasHighlightId}
      onLookup={onLookup}
      onAdd={onAdd}
      onHighlight={onHighlight}
      onUnhighlight={onUnhighlight}
      moveMode={moveMode}
    />
  );
}
