"use client";

import { LookupStackDragProvider } from "@/components/lookup/lookup-stack-drag-context";
import type { SelectionAnchor } from "@/lib/selection-anchor";
import { useLookupStackPosition } from "@/lib/use-lookup-stack-position";
import { type ReactNode, type RefObject } from "react";

type Props = {
    stackRef: RefObject<HTMLDivElement | null>;
    anchor: SelectionAnchor;
    positionKey: string;
    remeasureDeps?: unknown[];
    zIndex?: number;
    children: ReactNode;
};

export function SelectionLookupStackShell({
    stackRef,
    anchor,
    positionKey,
    remeasureDeps = [],
    zIndex = 90,
    children,
}: Props) {
    const pos = useLookupStackPosition(stackRef, anchor, positionKey, remeasureDeps);

    if (!pos.style) return null;

    const drag = {
        onPointerDown: pos.onPointerDown,
        onPointerMove: pos.onPointerMove,
        onPointerUp: pos.onPointerUp,
        nudge: pos.nudge,
        resetOffset: pos.resetOffset,
    };

    return (
        <div
            ref={stackRef}
            data-lookup-ui="stack"
            className="pointer-events-none fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-auto max-sm:translate-x-0"
            style={{ ...pos.style, zIndex }}
        >
            <LookupStackDragProvider value={drag}>
                <div className="pointer-events-auto flex flex-col items-center gap-1 max-sm:w-full max-sm:px-3 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                    {children}
                </div>
            </LookupStackDragProvider>
        </div>
    );
}
