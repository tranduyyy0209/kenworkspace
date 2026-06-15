"use client";

import { useCallback, useEffect, useState } from "react";

export type MeetsScreenShareFitMode = "fit" | "fill";

const STORAGE_KEY = "meets:screen-share-fit";

function readStoredMode(): MeetsScreenShareFitMode {
    if (typeof window === "undefined") {
        return "fit";
    }
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved === "fill" || saved === "fit") {
            return saved;
        }
    }
    catch {
        /* private mode / blocked storage */
    }
    return "fit";
}

export function useMeetsScreenShareFit() {
    const [mode, setMode] = useState<MeetsScreenShareFitMode>("fit");

    useEffect(() => {
        setMode(readStoredMode());
    }, []);

    const setFitMode = useCallback((next: MeetsScreenShareFitMode) => {
        setMode(next);
        try {
            localStorage.setItem(STORAGE_KEY, next);
        }
        catch {
            /* ignore */
        }
    }, []);

    const objectFit: "contain" | "cover" = mode === "fit" ? "contain" : "cover";

    return { mode, setFitMode, objectFit };
}
