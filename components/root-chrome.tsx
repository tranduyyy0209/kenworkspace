"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { AuthGate } from "@/components/auth-gate";

/**
 * Bookmarklet popups (dictionary, translate, read) get a bare frame, so they
 * never download the site chrome: sidebar, daily tasks, Meet, Watch and the
 * YouTube dock live in a separate chunk loaded only by normal pages.
 */
export const POPUP_PATHS = new Set(["/define-popup", "/translate-popup", "/read-popup"]);

const SiteChrome = dynamic(() => import("@/components/site-chrome").then((m) => m.SiteChrome));

export function RootChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "";
  if (POPUP_PATHS.has(pathname)) {
    return (
      <main className="relative flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden">
        <AuthGate>
          <div
            className={
              pathname === "/define-popup"
                ? "fixed inset-0 z-[1] overflow-hidden bg-zinc-50 dark:bg-zinc-950"
                : "fixed inset-0 z-[1] box-border flex items-center justify-center overflow-x-hidden overflow-y-auto bg-zinc-50 p-4 dark:bg-zinc-950"
            }
          >
            {children}
          </div>
        </AuthGate>
      </main>
    );
  }
  return <SiteChrome>{children}</SiteChrome>;
}
