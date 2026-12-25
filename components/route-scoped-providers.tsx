"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { MeetCallProvider } from "@/lib/meet-call-context";
import { WatchPartyProvider } from "@/lib/watch-party-context";
import { YTPlayerProvider, YT_PLAYER_STORAGE_KEY } from "@/lib/yt-player-context";

import { MEET_PROVIDER_PIN_KEY, WATCH_PROVIDER_PIN_KEY } from "@/lib/route-provider-pins";

const MEET_PATH_RE = /^\/call(\/|$)|^\/chess(\/|$)/;
const WATCH_PATH_RE = /^\/watch(\/|$)/;
const YT_PATH_RE = /^\/videos(\/|$)/;

function pathNeedsMeet(path: string): boolean {
  return MEET_PATH_RE.test(path);
}

function pathNeedsWatch(path: string): boolean {
  return WATCH_PATH_RE.test(path);
}

function pathNeedsYt(path: string): boolean {
  return YT_PATH_RE.test(path);
}

function readProviderPin(key: string): boolean {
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
    const raw = sessionStorage.getItem(YT_PLAYER_STORAGE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw) as {
      current?: { videoId?: string } | null;
      queue?: { videoId?: string }[];
    };
    if (data.current?.videoId) return true;
    return Array.isArray(data.queue) && data.queue.some((x) => x?.videoId);
  } catch {
    return false;
  }
}

/**
 * Mount Meet / Watch / YT providers only on routes that need them (or when a
 * session/player was already active this tab).
 */
export function RouteScopedProviders({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "";
  const [meetPinned, setMeetPinned] = useState(false);
  const [watchPinned, setWatchPinned] = useState(false);
  const [ytPinned, setYtPinned] = useState(false);
  const [pinsReady, setPinsReady] = useState(false);

  useEffect(() => {
    setMeetPinned(readProviderPin(MEET_PROVIDER_PIN_KEY));
    setWatchPinned(readProviderPin(WATCH_PROVIDER_PIN_KEY));
    setYtPinned(hasPersistedYtPlayer());
    setPinsReady(true);
  }, []);

  useEffect(() => {
    if (pathNeedsMeet(pathname)) {
      setMeetPinned(true);
      try {
        sessionStorage.setItem(MEET_PROVIDER_PIN_KEY, "1");
      } catch {
        /* ignore */
      }
    }
  }, [pathname]);

  useEffect(() => {
    if (pathNeedsWatch(pathname)) {
      setWatchPinned(true);
      try {
        sessionStorage.setItem(WATCH_PROVIDER_PIN_KEY, "1");
      } catch {
        /* ignore */
      }
    }
  }, [pathname]);

  useEffect(() => {
    if (pathNeedsYt(pathname)) {
      setYtPinned(true);
    }
  }, [pathname]);

  useEffect(() => {
    const onMeetPin = () => setMeetPinned(true);
    const onWatchPin = () => setWatchPinned(true);
    const onMeetUnpin = () => setMeetPinned(readProviderPin(MEET_PROVIDER_PIN_KEY));
    const onWatchUnpin = () => setWatchPinned(readProviderPin(WATCH_PROVIDER_PIN_KEY));
    window.addEventListener("meet-provider-pin", onMeetPin);
    window.addEventListener("watch-provider-pin", onWatchPin);
    window.addEventListener("meet-provider-unpin", onMeetUnpin);
    window.addEventListener("watch-provider-unpin", onWatchUnpin);
    return () => {
      window.removeEventListener("meet-provider-pin", onMeetPin);
      window.removeEventListener("watch-provider-pin", onWatchPin);
      window.removeEventListener("meet-provider-unpin", onMeetUnpin);
      window.removeEventListener("watch-provider-unpin", onWatchUnpin);
    };
  }, []);

  if (!pinsReady) {
    return <>{children}</>;
  }

  const needsMeet = pathNeedsMeet(pathname) || meetPinned;
  const needsWatch = pathNeedsWatch(pathname) || watchPinned;
  const needsYt = pathNeedsYt(pathname) || ytPinned;

  let tree = children;
  if (needsYt) tree = <YTPlayerProvider>{tree}</YTPlayerProvider>;
  if (needsWatch) tree = <WatchPartyProvider>{tree}</WatchPartyProvider>;
  if (needsMeet) tree = <MeetCallProvider>{tree}</MeetCallProvider>;

  return tree;
}
