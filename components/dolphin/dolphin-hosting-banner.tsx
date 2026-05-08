"use client";

import { useMemo } from "react";

function isLikelyCloudDeployedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h.endsWith(".vercel.app") ||
    h.endsWith(".netlify.app") ||
    h.endsWith(".cloudflarepages.dev")
  );
}

/** Warn when the UI is on common cloud hosts: Dolphin Local API + Playwright cannot run there. */
export function DolphinHostingBanner() {
  const show = useMemo(() => {
    if (typeof window === "undefined") return false;
    return isLikelyCloudDeployedHostname(window.location.hostname);
  }, []);

  if (!show) return null;

  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
      <p className="font-medium">Dolphin: cloud hosting cannot drive Local API</p>
      <p className="mt-2 text-amber-900/90 dark:text-amber-100/90">
        Launching a profile and Gmail automation calls Dolphin Anty&apos;s{" "}
        <strong>Local API</strong> (default{" "}
        <code className="rounded bg-amber-100 px-1 dark:bg-amber-900">
          127.0.0.1:3001
        </code>
        ) from the <strong>Next.js server</strong> and connects Playwright to the
        browser. On Vercel/Netlify/Cloudflare Pages the server is remote, so it is
        not on your PC and cannot reach Dolphin. Run{" "}
        <code className="rounded bg-amber-100 px-1 dark:bg-amber-900">
          npm run dev
        </code>{" "}
        (or <code className="rounded bg-amber-100 px-1 dark:bg-amber-900">npm run start</code>) on the{" "}
        <strong>same machine</strong> where the Dolphin desktop app is open, and open
        this site from that machine (usually port <strong>3000</strong> for Next,{" "}
        <strong>3001</strong> for Dolphin). Cloud API profile creation may still work;
        local launch/login does not.
      </p>
      <p className="mt-2 text-amber-900/90 dark:text-amber-100/90" lang="vi">
        <strong>3001</strong> là cổng Local API của ứng Dolphin trên máy bạn;{" "}
        <strong>3000</strong> (hoặc cổng bạn cấu hình) là Next.js. Deploy lên cloud
        không chạy được bước này vì server không nằm trên máy bạn. Khắc phục: mở
        Dolphin Anty trên máy, chạy Next local/self-hosted trên cùng máy đó, rồi dùng
        trang từ <code className="rounded bg-amber-100 px-1 dark:bg-amber-900">localhost</code>{" "}
        / mạng nội bộ của bạn.
      </p>
    </div>
  );
}
