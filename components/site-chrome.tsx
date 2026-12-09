"use client";

import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { RouteScopedProviders } from "@/components/route-scoped-providers";

/** Full site frame: sidebar, daily tasks, Meet / Watch / YouTube layers. */
export function SiteChrome({ children }: { children: ReactNode }) {
  return (
    <RouteScopedProviders>
      <AppShell>{children}</AppShell>
    </RouteScopedProviders>
  );
}
