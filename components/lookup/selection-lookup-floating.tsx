"use client";

import { LookupStackDragProvider } from "@/components/lookup/lookup-stack-drag-context";
import type { SelectionAnchor } from "@/lib/selection-anchor";
import { useLookupStackPosition } from "@/lib/use-lookup-stack-position";
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";

export function shouldDismissSelectionLookup(
    target: EventTarget | null,
    popupEl: HTMLElement | null,
    articleEl: HTMLElement | null,
): boolean {
    if (!(target instanceof Node)) return false;
    if (popupEl?.contains(target)) return false;
    if (articleEl?.contains(target)) return false;
    if (target instanceof Element && target.closest("[data-lookup-ui]")) return false;
    return true;
}

type Props = {
    anchor: SelectionAnchor;
    positionKey: string;
    articleRootRef: RefObject<HTMLElement | null>;
    onClose: () => void;
    toolbar?: ReactNode;
    header?: ReactNode;
    children?: ReactNode;
    zIndex?: number;
    widthClass?: string;
    remeasureDeps?: unknown[];
};

export function SelectionLookupFloating({
    anchor,
    positionKey,
    articleRootRef,
    onClose,
    toolbar,
    header,
    children,
    zIndex = 90,
    widthClass = "w-[min(92vw,420px)]",
    remeasureDeps = [],
}: Props) {
    const rootRef = useRef<HTMLDivElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const pos = useLookupStackPosition(rootRef, anchor, positionKey, [
        children,
        header,
        toolbar,
        ...remeasureDeps,
    ]);

    useLayoutEffect(() => {
        const panel = panelRef.current;
        if (!panel) return;
        const maxH = Math.min(Math.floor(window.innerHeight * 0.7), 480);
        panel.style.maxHeight = `${maxH}px`;
    }, [children, header, toolbar, pos.placeAbove]);

    useLayoutEffect(() => {
        const onDown = (e: MouseEvent) => {
            if (
                !shouldDismissSelectionLookup(
                    e.target,
                    rootRef.current,
                    articleRootRef.current,
                )
            ) {
                return;
            }
            onClose();
        };
        document.addEventListener("mousedown", onDown);
        return () => document.removeEventListener("mousedown", onDown);
    }, [articleRootRef, onClose]);

    useLayoutEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [onClose]);

    if (!pos.style) return null;

    const showPanel = Boolean(header || children);

    const drag = {
        onPointerDown: pos.onPointerDown,
        onPointerMove: pos.onPointerMove,
        onPointerUp: pos.onPointerUp,
        nudge: pos.nudge,
        resetOffset: pos.resetOffset,
    };

    return (
        <div
            ref={rootRef}
            data-lookup-ui="stack"
            className="pointer-events-none fixed"
            style={{ ...pos.style, zIndex }}
        >
            <LookupStackDragProvider value={drag}>
                <div className="pointer-events-auto flex flex-col items-center gap-1">
                    {toolbar ? <div data-lookup-ui="toolbar">{toolbar}</div> : null}
                    {showPanel ? (
                    <div
                        ref={panelRef}
                        data-lookup-ui="panel"
                        className={`${widthClass} flex max-h-[70vh] flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900`}
                    >
                        {header}
                        {children ? (
                        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2">
                            {children}
                        </div>
                        ) : null}
                    </div>
                    ) : null}
                </div>
            </LookupStackDragProvider>
        </div>
    );
}
