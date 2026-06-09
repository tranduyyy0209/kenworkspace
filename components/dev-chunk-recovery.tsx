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
    // `npm run dev` binds 127.0.0.1 only; a stray `npm run start` on :3000 can steal
    // localhost (IPv6) and serve HTML without dev CSS — always use 127.0.0.1 locally.
    if (window.location.hostname === "localhost") {
      const url = new URL(window.location.href);
      url.hostname = "127.0.0.1";
      window.location.replace(url.toString());
      return;
    }

    if (process.env.NODE_ENV !== "development") return;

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
