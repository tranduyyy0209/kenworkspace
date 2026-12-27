"use client";

import { usePathname } from "next/navigation";
import { useMeetCallOptional } from "@/lib/meet-call-context";
import { useWatchPartyOptional } from "@/lib/watch-party-context";
import { useYTPlayerControlsOptional } from "@/lib/yt-player-context";

const MEET_PATH_RE = /^\/call(\/|$)/;
const WATCH_PATH_RE = /^\/watch(\/|$)/;

/** Which players to load: LiveKit is ~150 KB, so only in a call (or on the page that starts one). */
export function useShellPersistentLayers(): { meet: boolean; watch: boolean; yt: boolean } {
  const pathname = usePathname() ?? "";
  const meet = useMeetCallOptional();
  const watch = useWatchPartyOptional();
  const yt = useYTPlayerControlsOptional();
  return {
    meet: MEET_PATH_RE.test(pathname) || Boolean(meet?.session),
    watch: WATCH_PATH_RE.test(pathname) || Boolean(watch?.session),
    yt: Boolean(yt?.current?.videoId),
  };
}
