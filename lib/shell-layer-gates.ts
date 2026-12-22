"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useMeetCallOptional } from "@/lib/meet-call-context";
import { useWatchPartyOptional } from "@/lib/watch-party-context";
import { useYTPlayerControlsOptional } from "@/lib/yt-player-context";
import { MEET_PROVIDER_PIN_KEY, WATCH_PROVIDER_PIN_KEY } from "@/lib/route-provider-pins";
import { YT_PLAYER_STORAGE_KEY } from "@/lib/yt-player-context";

const MEET_PATH_RE = /^\/call(\/|$)|^\/chess(\/|$)/;
const WATCH_PATH_RE = /^\/watch(\/|$)/;
const YT_PATH_RE = /^\/videos(\/|$)/;

function readPin(key: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function hasPersistedYtPlayer(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = localStorage.getItem(YT_PLAYER_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { videoId?: string };
    return Boolean(parsed?.videoId);
  } catch {
    return false;
  }
}

/** Whether persistent Meet/Watch/YT shell layers should mount (avoid loading chunks on every route). */
export function useShellPersistentLayers(): {
  meet: boolean;
  watch: boolean;
  yt: boolean;
  ready: boolean;
} {
  const pathname = usePathname() ?? "";
  const meetCtx = useMeetCallOptional();
  const watchCtx = useWatchPartyOptional();
  const ytCtx = useYTPlayerControlsOptional();
  const [pins, setPins] = useState({ meet: false, watch: false, yt: false });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setPins({
      meet: readPin(MEET_PROVIDER_PIN_KEY),
      watch: readPin(WATCH_PROVIDER_PIN_KEY),
      yt: hasPersistedYtPlayer(),
    });
    setReady(true);
  }, []);

  const meet =
    ready &&
    (MEET_PATH_RE.test(pathname) ||
      pins.meet ||
      Boolean(meetCtx?.session));
  const watch =
    ready &&
    (WATCH_PATH_RE.test(pathname) ||
      pins.watch ||
      Boolean(watchCtx?.session));
  const yt =
    ready &&
    (YT_PATH_RE.test(pathname) ||
      pins.yt ||
      Boolean(ytCtx?.current?.videoId));

  return { meet, watch, yt, ready };
}
