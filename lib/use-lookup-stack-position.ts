"use client";

import { useEffect, useLayoutEffect, useState, type RefObject } from "react";
import type { SelectionAnchor } from "@/lib/selection-anchor";
import { useDragOffset } from "@/lib/use-drag-offset";

const GAP = 10;
const MARGIN = 12;

export function useLookupStackPosition(
    stackRef: RefObject<HTMLElement | null>,
    anchor: SelectionAnchor | null,
    resetKey: string,
    remeasureDeps: unknown[] = [],
) {
    const drag = useDragOffset(resetKey);
    const [placeAbove, setPlaceAbove] = useState(false);
    const [autoNudge, setAutoNudge] = useState({ x: 0, y: 0 });

    useEffect(() => {
        setAutoNudge({ x: 0, y: 0 });
        setPlaceAbove(false);
    }, [resetKey]);

    useLayoutEffect(() => {
        if (!anchor || !stackRef.current) return;
        const h = stackRef.current.getBoundingClientRect().height || 280;
        const spaceBelow = window.innerHeight - anchor.bottom - GAP - MARGIN;
        const spaceAbove = anchor.top - GAP - MARGIN;
        setPlaceAbove(spaceBelow < Math.min(h, 260) && spaceAbove > spaceBelow);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- remeasureDeps trigger remeasure
    }, [anchor, resetKey, stackRef, ...remeasureDeps]);

    useLayoutEffect(() => {
        if (!anchor) return;

        const fit = () => {
            const el = stackRef.current;
            if (!el) return;
            const r = el.getBoundingClientRect();
            let dx = 0;
            let dy = 0;
            if (r.right > window.innerWidth - MARGIN) {
                dx = window.innerWidth - MARGIN - r.right;
            }
            if (r.left < MARGIN) {
                dx = MARGIN - r.left;
            }
            if (r.bottom > window.innerHeight - MARGIN) {
                dy = window.innerHeight - MARGIN - r.bottom;
            }
            if (r.top < MARGIN) {
                dy = MARGIN - r.top;
            }
            setAutoNudge((prev) =>
                prev.x === dx && prev.y === dy ? prev : { x: dx, y: dy },
            );
        };

        fit();
        const id = requestAnimationFrame(fit);
        return () => cancelAnimationFrame(id);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- remeasureDeps trigger refit
    }, [
        anchor,
        resetKey,
        placeAbove,
        drag.offset.x,
        drag.offset.y,
        stackRef,
        ...remeasureDeps,
    ]);

    if (!anchor) {
        return {
            style: undefined,
            placeAbove: false,
            ...drag,
        };
    }

    const baseTop = placeAbove ? anchor.top - GAP : anchor.bottom + GAP;
    const transform = placeAbove ? "translate(-50%, -100%)" : "translate(-50%, 0)";

    return {
        style: {
            left: anchor.x + drag.offset.x + autoNudge.x,
            top: baseTop + drag.offset.y + autoNudge.y,
            transform,
        } as const,
        placeAbove,
        ...drag,
    };
}
