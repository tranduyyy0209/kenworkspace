"use client";
import { PropsWithChildren, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { isIeltsExamPath } from "@/hooks/use-app-sidebar-open";
const scrollPositions = new Map<string, number>();
export function MainScrollShell({ children }: PropsWithChildren) {
    const pathname = usePathname() ?? "";
    const containerRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const node = containerRef.current;
        if (!node)
            return;
        const fromMemory = scrollPositions.get(pathname);
        const fromSession = window.sessionStorage.getItem(`scroll:${pathname}`);
        const restored = fromMemory ?? (fromSession ? Number.parseInt(fromSession, 10) : 0);
        node.scrollTop = Number.isFinite(restored) ? restored : 0;
    }, [pathname]);
    useEffect(() => {
        const node = containerRef.current;
        if (!node)
            return;
        let rafId = 0;
        const saveScroll = () => {
            scrollPositions.set(pathname, node.scrollTop);
            window.sessionStorage.setItem(`scroll:${pathname}`, String(node.scrollTop));
        };
        const onScroll = () => {
            if (rafId)
                cancelAnimationFrame(rafId);
            rafId = requestAnimationFrame(() => {
                saveScroll();
                rafId = 0;
            });
        };
        node.addEventListener("scroll", onScroll, { passive: true });
        return () => {
            if (rafId)
                cancelAnimationFrame(rafId);
            saveScroll();
            node.removeEventListener("scroll", onScroll);
        };
    }, [pathname]);
    /** Hub only: must scroll (recent rooms, etc.). In-room: keep overflow hidden for video layout. */
    const meetHub =
        pathname === "/call" ||
        pathname === "/call/";
    const meetInRoom = pathname.startsWith("/call/") && pathname.length > "/call/".length;
    const watchHub = pathname === "/watch" || pathname === "/watch/";
    const watchInRoom = pathname.startsWith("/watch/") && pathname.length > "/watch/".length;
    if (meetHub || watchHub) {
        return (
            <div
                ref={containerRef}
                data-main-scroll
                className="min-h-0 min-w-0 w-full max-w-full flex-1 overflow-y-auto overflow-x-hidden md:h-full md:min-h-0 md:pr-2"
            >
                {children}
            </div>
        );
    }
    /** Notes + in-room video + videos hub: inner panes manage scroll. Home /news must scroll in this shell (md:h-screen + overflow-hidden on root). */
    if (pathname === "/notes" || pathname === "/videos" || meetInRoom || watchInRoom) {
        return (
            <div className="flex min-h-[100svh] min-w-0 flex-1 flex-col overflow-hidden md:h-full md:min-h-0">
                {children}
            </div>
        );
    }
    /** Chess analysis: flex chain must include min-h-0 so inner overflow-y-auto gets a bounded height; otherwise content is clipped with no scroll. */
    if (pathname === "/chess/analysis") {
        return (
            <div className="flex min-h-0 min-w-0 w-full max-w-full flex-1 flex-col overflow-hidden md:h-full md:min-h-0">
                {children}
            </div>
        );
    }
    /** Chess: on mobile let document scroll; on md+ the inner pane manages its own scroll */
    if (pathname === "/chess" || pathname.startsWith("/chess/")) {
        return (
            <div className="flex min-h-0 flex-1 flex-col overflow-x-hidden md:h-full md:overflow-hidden">
                {children}
            </div>
        );
    }
    /** IELTS reading/listening: fixed viewport shell; only inner panes scroll. */
    if (isIeltsExamPath(pathname)) {
        return (
            <div
                ref={containerRef}
                data-main-scroll
                data-ielts-exam-viewport
                className="flex h-full max-h-[100dvh] min-h-0 min-w-0 w-full max-w-full flex-1 flex-col overflow-hidden md:h-full md:max-h-full"
            >
                {children}
            </div>
        );
    }
    /** Portfolio home: fill viewport beside sidebar (flex-1 + min height on small screens). */
    if (pathname === "/" || pathname === "/portfolio") {
        return (
            <div
                ref={containerRef}
                data-main-scroll
                className="flex min-h-[100svh] min-w-0 w-full max-w-full flex-1 flex-col overflow-x-hidden overflow-y-auto md:h-full md:min-h-0 md:flex-1 md:pr-2"
            >
                {children}
            </div>
        );
    }
    return (
        <div
            ref={containerRef}
            data-main-scroll
            className="min-h-0 min-w-0 w-full max-w-full flex-1 overflow-y-auto overflow-x-hidden md:pr-2"
        >
            {children}
        </div>
    );
}
