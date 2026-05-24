"use client";

import type { ReactNode } from "react";

type Props = {
    header: ReactNode;
    footer?: ReactNode;
    children: ReactNode;
};

/** Shared card frame for IELTS reading/listening: header + scroll body + pinned footer. */
export function IeltsExamSectionFrame({ header, footer, children }: Props) {
    return (
        <section className="ielts-exam-section rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            {header}
            <div className="ielts-exam-section-body">{children}</div>
            {footer ?? null}
        </section>
    );
}
