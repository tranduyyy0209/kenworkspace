"use client";

import { usePathname } from "next/navigation";
import { WatchPartySession } from "@/components/livekit/WatchPartySession";
import { useWatchPartyOptional } from "@/lib/watch-party-context";
import { watchPathMatchesRoom } from "@/lib/watch-party-path";

const SHELL_FULL_OUTER =
    "absolute inset-0 z-20 flex min-h-0 flex-col bg-[#F6F7F9] dark:bg-[#0a0a0b]";
const SHELL_BACKGROUND =
    "pointer-events-none fixed left-0 top-0 h-px w-px overflow-hidden opacity-0";

/**
 * Keep WatchParty LiveKit room alive across routes: full UI on matching
 * /watch/:room, hidden background shell elsewhere (no unmount → no disconnect).
 */
export function WatchPersistentLayer() {
    const pathname = usePathname() ?? "";
    const watch = useWatchPartyOptional();
    if (!watch) return null;
    const { session } = watch;

    if (!session) {
        return null;
    }

    const isFull = watchPathMatchesRoom(pathname, session.displayName);

    const sessionEl = (
        <WatchPartySession
            key={session.displayName}
            token={session.token}
            serverUrl={session.serverUrl}
            roomDisplayName={session.displayName}
        />
    );

    if (isFull) {
        return (
            <div className={SHELL_FULL_OUTER}>
                <div className="flex min-h-0 flex-1 flex-col">{sessionEl}</div>
            </div>
        );
    }

    return (
        <div className={SHELL_BACKGROUND} aria-hidden data-watch-background="true">
            {sessionEl}
        </div>
    );
}
