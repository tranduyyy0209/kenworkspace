"use client";

import { useEffect, useState } from "react";

/**
 * Why Meet screen share may be unavailable in the browser context.
 * - no-api: `getDisplayMedia` missing (common on mobile WebViews / older Safari).
 * - in-app-browser: Facebook/Messenger/Instagram/TikTok embedded browsers block capture.
 */
export type MeetsScreenShareBlockReason = "none" | "no-api" | "in-app-browser";

export function getMeetsScreenShareBlockReason(): MeetsScreenShareBlockReason {
  if (typeof navigator === "undefined") return "no-api";
  const md = navigator.mediaDevices;
  if (!md || typeof md.getDisplayMedia !== "function") {
    return "no-api";
  }
  const ua = navigator.userAgent || "";
  // Facebook / Messenger / Meta in-app tokens (iOS + Android)
  if (/\bFBAN\b|\bFBAV\b|\bFBIOS\b|\bFB_IAB\b|\bFB4A\b|\bFBBV\b/i.test(ua)) {
    return "in-app-browser";
  }
  if (/Instagram/i.test(ua)) return "in-app-browser";
  if (/musical_ly|BytedanceWebview|TikTok/i.test(ua)) return "in-app-browser";
  return "none";
}

export function useMeetsScreenShareBlocked(): {
  shareBlocked: boolean;
  blockReason: MeetsScreenShareBlockReason;
} {
  const [blockReason, setBlockReason] =
    useState<MeetsScreenShareBlockReason>("none");
  useEffect(() => {
    setBlockReason(getMeetsScreenShareBlockReason());
  }, []);
  return {
    shareBlocked: blockReason !== "none",
    blockReason,
  };
}
