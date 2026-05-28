"use client";

import type { ReactNode } from "react";

/** Full-width shell for IELTS reading/listening test pages (no max-w-6xl cap). */
export function IeltsExamPageShell({ children }: { children: ReactNode }) {
    return (
        <div className="ielts-exam mx-auto flex h-full min-h-0 w-full max-w-full flex-1 flex-col gap-1 overflow-hidden">
            {children}
        </div>
    );
}
