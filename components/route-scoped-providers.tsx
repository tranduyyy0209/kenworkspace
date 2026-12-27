"use client";

import type { ReactNode } from "react";
import { MeetCallProvider } from "@/lib/meet-call-context";
import { WatchPartyProvider } from "@/lib/watch-party-context";
import { YTPlayerProvider } from "@/lib/yt-player-context";

/**
 * Meet / Watch / YouTube state for the whole app. Always mounted: adding one of these around the
 * page later (as it was) throws the page away and loads it a second time. They hold state only;
 * the heavy players are loaded by the shell when there is a call or a video.
 */
export function RouteScopedProviders({ children }: { children: ReactNode }) {
  return (
    <MeetCallProvider>
      <WatchPartyProvider>
        <YTPlayerProvider>{children}</YTPlayerProvider>
      </WatchPartyProvider>
    </MeetCallProvider>
  );
}
