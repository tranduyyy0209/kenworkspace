"use client";

import type { ReactNode } from "react";

/** Full-width layout for IELTS writing/speaking practice & Cam test pages (matches reading/listening hub). */
export function IeltsPracticePageShell({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`w-full max-w-full space-y-4 ${className}`.trim()}>
      {children}
    </div>
  );
}
