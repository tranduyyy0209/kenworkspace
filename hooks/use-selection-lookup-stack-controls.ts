"use client";

import { useCallback, useEffect, useState } from "react";
import { useLookupStackDragOptional } from "@/components/lookup/lookup-stack-drag-context";
import {
  useSelectionLookupShortcuts,
  type SelectionLookupShortcutActions,
} from "@/hooks/use-selection-lookup-shortcuts";

/** Toolbar shortcuts + M move mode with arrow keys (inside lookup stack shell). */
export function useSelectionLookupStackControls(
  active: boolean,
  actions: SelectionLookupShortcutActions,
) {
  const drag = useLookupStackDragOptional();
  const [moveMode, setMoveMode] = useState(false);

  useEffect(() => {
    if (!active) setMoveMode(false);
  }, [active]);

  const toggleMove = useCallback(() => {
    setMoveMode((m) => !m);
  }, []);

  useSelectionLookupShortcuts(
    active,
    {
      ...actions,
      onMove: drag?.nudge ? toggleMove : actions.onMove,
    },
    { moveMode, nudge: drag?.nudge },
  );

  return {
    moveMode,
    toggleMove,
    resetPosition: drag?.resetOffset,
  };
}
