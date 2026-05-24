"use client";

import type { ReactNode } from "react";

type Props = {
    header?: ReactNode;
    footer?: ReactNode;
    children: ReactNode;
};

/** Shared card frame: header + scrollable body + pinned footer. */
export function IeltsExamSectionFrame({ header, footer, children }: Props) {
    return (
        <section className="ielts-exam-section flex min-h-0 flex-1 flex-col rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            {header ?? null}
            <div className="ielts-exam-section-body min-h-0">{children}</div>
            {footer ?? null}
        </section>
    );
}
