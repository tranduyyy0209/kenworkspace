"use client";

import { useEffect, useState } from "react";

export const APP_SIDEBAR_OPEN_STORAGE_KEY = "sidebarOpen";
export const APP_SIDEBAR_OPEN_EVENT = "app-sidebar-open-change";

function readSidebarOpen(): boolean {
    if (typeof window === "undefined") return true;
    return window.localStorage.getItem(APP_SIDEBAR_OPEN_STORAGE_KEY) !== "false";
}

export function notifyAppSidebarOpenChange(open: boolean): void {
    if (typeof document !== "undefined") {
        document.documentElement.dataset.sidebarOpen = open ? "true" : "false";
    }
    if (typeof window !== "undefined") {
        window.dispatchEvent(
            new CustomEvent(APP_SIDEBAR_OPEN_EVENT, { detail: { open } }),
        );
    }
}

/** Mirrors SiteNav sidebar toggle (localStorage `sidebarOpen`). */
export function useAppSidebarOpen(): boolean {
    const [open, setOpen] = useState(true);

    useEffect(() => {
        const sync = () => setOpen(readSidebarOpen());
        sync();
        const onChange = (event: Event) => {
            const detail = (event as CustomEvent<{ open?: boolean }>).detail;
            if (typeof detail?.open === "boolean") {
                setOpen(detail.open);
            } else {
                sync();
            }
        };
        window.addEventListener(APP_SIDEBAR_OPEN_EVENT, onChange);
        return () => window.removeEventListener(APP_SIDEBAR_OPEN_EVENT, onChange);
    }, []);

    return open;
}

export function isIeltsExamPath(path: string): boolean {
    if (path.startsWith("/reading/practice")) return false;
    if (path.startsWith("/listening/practice")) return false;
    return (
        /^\/reading\/[^/]+\/[^/]+/.test(path) ||
        /^\/listening\/[^/]+\/[^/]+/.test(path)
    );
}
