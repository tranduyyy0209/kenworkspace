"use client";

import type { ReactNode } from "react";

/** Full-width shell for IELTS reading/listening test pages (no max-w-6xl cap). */
export function IeltsExamPageShell({ children }: { children: ReactNode }) {
    return (
        <div className="ielts-exam mx-auto flex min-h-0 flex-1 w-full max-w-full flex-col gap-3 overflow-hidden">
            {children}
        </div>
    );
}
