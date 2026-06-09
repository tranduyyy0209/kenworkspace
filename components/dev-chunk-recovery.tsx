"use client";

import { useEffect } from "react";

const RELOAD_KEY = "ken-dev-chunk-reload";

function isStaleChunkError(reason: unknown): boolean {
  const msg =
    reason instanceof Error
      ? reason.message
      : typeof reason === "string"
        ? reason
        : "";
  return /Loading chunk|ChunkLoadError|failed to fetch dynamically imported module/i.test(
    msg,
  );
}

/** Dev-only: one auto-reload when webpack chunks go stale after `npm run dev` restart. */
export function DevChunkRecovery() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;

    // Keep Ken auth in one localStorage origin (matches `npm run dev --hostname 127.0.0.1`).
    if (window.location.hostname === "localhost") {
      const url = new URL(window.location.href);
      url.hostname = "127.0.0.1";
      window.location.replace(url.toString());
      return;
    }

    const reloadOnce = (reason: unknown) => {
      if (!isStaleChunkError(reason)) return;
      if (sessionStorage.getItem(RELOAD_KEY)) return;
      sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
      window.location.reload();
    };

    const onRejection = (event: PromiseRejectionEvent) => {
      reloadOnce(event.reason);
    };
    const onError = (event: ErrorEvent) => {
      reloadOnce(event.error ?? event.message);
    };

    window.addEventListener("unhandledrejection", onRejection);
    window.addEventListener("error", onError);
    return () => {
      window.removeEventListener("unhandledrejection", onRejection);
      window.removeEventListener("error", onError);
    };
  }, []);

  return null;
}
