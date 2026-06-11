import type { NextRequest } from "next/server";

function isTypicalCloudServerlessHost(): boolean {
  return (
    process.env.VERCEL === "1" ||
    process.env.NETLIFY === "true" ||
    process.env.CF_PAGES === "1"
  );
}

/** Browser hostname may call BlackHole / lesson-voice local APIs. */
export function isLocalMacAudioClientHost(hostname?: string): boolean {
  const h = (hostname ?? "").toLowerCase();
  return h === "localhost" || h === "127.0.0.1" || h === "::1";
}

function requestHostIsLoopback(hostHeader: string): boolean {
  const host = hostHeader.toLowerCase();
  return (
    host.startsWith("127.0.0.1:") ||
    host.startsWith("localhost:") ||
    host.startsWith("[::1]:")
  );
}

/**
 * BlackHole + ffmpeg lesson voice only run on the Mac that hosts Next.js.
 * Allow loopback even under `next start` (production build); block cloud deploys.
 */
export function allowLocalMacAudioApi(req: NextRequest): boolean {
  if (process.env.BLACKHOLE_ALLOW_LOCAL === "true") return true;
  if (isTypicalCloudServerlessHost()) return false;
  const host = req.headers.get("host") ?? "";
  return requestHostIsLoopback(host);
}

export const LOCAL_MAC_AUDIO_DEV_ONLY_REASON =
  "Chỉ dùng khi chạy Next trên localhost (npm run dev hoặc npm run start @ 127.0.0.1).";
