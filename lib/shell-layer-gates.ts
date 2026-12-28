"use client";

import { usePathname } from "next/navigation";
import { useMeetCallOptional } from "@/lib/meet-call-context";
import { useWatchPartyOptional } from "@/lib/watch-party-context";
import { useAuth } from "@/lib/auth-context";

const MEET_PATH_RE = /^\/call(\/|$)/;
const WATCH_PATH_RE = /^\/watch(\/|$)/;

/** Which players to load: LiveKit is ~150 KB, so only in a call (or on the page that starts one).
 *  The music icon is on every screen once logged in (its playlists need an account). */
export function useShellPersistentLayers(): { meet: boolean; watch: boolean; music: boolean } {
  const pathname = usePathname() ?? "";
  const meet = useMeetCallOptional();
  const watch = useWatchPartyOptional();
  const { user } = useAuth();
  return {
    meet: MEET_PATH_RE.test(pathname) || Boolean(meet?.session),
    watch: WATCH_PATH_RE.test(pathname) || Boolean(watch?.session),
    music: Boolean(user),
  };
}
