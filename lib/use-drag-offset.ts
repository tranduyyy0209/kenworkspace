"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Pointer drag offset (resets when resetKey changes). */
export function useDragOffset(resetKey: string) {
    const [offset, setOffset] = useState({ x: 0, y: 0 });
    const dragging = useRef(false);
    const start = useRef({ x: 0, y: 0, ox: 0, oy: 0 });

    useEffect(() => {
        setOffset({ x: 0, y: 0 });
    }, [resetKey]);

    const onPointerDown = useCallback((e: React.PointerEvent) => {
        if (e.button !== 0) return;
        dragging.current = true;
        start.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        e.preventDefault();
    }, [offset.x, offset.y]);

    const onPointerMove = useCallback((e: React.PointerEvent) => {
        if (!dragging.current) return;
        setOffset({
            x: start.current.ox + (e.clientX - start.current.x),
            y: start.current.oy + (e.clientY - start.current.y),
        });
    }, []);

    const onPointerUp = useCallback((e: React.PointerEvent) => {
        if (!dragging.current) return;
        dragging.current = false;
        try {
            (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
        } catch {
            /* ignore */
        }
    }, []);

    const resetOffset = useCallback(() => {
        setOffset({ x: 0, y: 0 });
    }, []);

    const nudge = useCallback((dx: number, dy: number) => {
        if (dx === 0 && dy === 0) return;
        setOffset((prev) => ({ x: prev.x + dx, y: prev.y + dy }));
    }, []);

    return { offset, setOffset, resetOffset, nudge, onPointerDown, onPointerMove, onPointerUp };
}

/** Start stack drag unless the target is an interactive control. */
export function stackDragPointerDown(
    e: React.PointerEvent,
    onPointerDown: (e: React.PointerEvent) => void,
) {
    if ((e.target as Element).closest("button, a, input, textarea, select, [role='button']")) {
        return;
    }
    onPointerDown(e);
}
