"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { useDragOffset } from "@/lib/use-drag-offset";

export type LookupStackDragHandlers = Pick<
    ReturnType<typeof useDragOffset>,
    "onPointerDown" | "onPointerMove" | "onPointerUp" | "nudge" | "resetOffset"
>;

const LookupStackDragContext = createContext<LookupStackDragHandlers | null>(null);

export function LookupStackDragProvider({
    value,
    children,
}: {
    value: LookupStackDragHandlers;
    children: ReactNode;
}) {
    return (
        <LookupStackDragContext.Provider value={value}>
            {children}
        </LookupStackDragContext.Provider>
    );
}

export function useLookupStackDrag(): LookupStackDragHandlers {
    const ctx = useContext(LookupStackDragContext);
    if (!ctx) {
        throw new Error("useLookupStackDrag must be used inside SelectionLookupStackShell");
    }
    return ctx;
}

export function useLookupStackDragOptional(): LookupStackDragHandlers | null {
    return useContext(LookupStackDragContext);
}
