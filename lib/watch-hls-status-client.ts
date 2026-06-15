"use client";

import { authFetch } from "@/lib/auth-context";
import { isR2PublicMoviesUrl, r2KeyFromPublicUrl } from "@/lib/r2-url";
import type { WatchPlaybackKind } from "@/lib/watch-hls-url";

export type R2HlsPlaybackStatus = {
    exists: boolean;
    hlsUrl: string | null;
    transcodeRecommended: boolean;
};

export async function fetchR2HlsPlaybackStatus(
    mp4Url: string,
): Promise<R2HlsPlaybackStatus | null> {
    if (!isR2PublicMoviesUrl(mp4Url)) {
        return null;
    }
    const key = r2KeyFromPublicUrl(mp4Url);
    if (!key) {
        return null;
    }
    try {
        const res = await authFetch(
            `/api/r2/hls-status?key=${encodeURIComponent(key)}`,
        );
        if (!res.ok) {
            return null;
        }
        const data = (await res.json()) as {
            exists?: boolean;
            hlsUrl?: string | null;
            transcodeRecommended?: boolean;
        };
        return {
            exists: Boolean(data.exists),
            hlsUrl: typeof data.hlsUrl === "string" ? data.hlsUrl : null,
            transcodeRecommended: Boolean(data.transcodeRecommended),
        };
    }
    catch {
        return null;
    }
}

export async function resolveR2HlsPlaybackIfReady(
    mp4Url: string,
): Promise<{ url: string; kind: WatchPlaybackKind } | null> {
    const status = await fetchR2HlsPlaybackStatus(mp4Url);
    if (status?.exists && status.hlsUrl) {
        return { url: status.hlsUrl, kind: "hls" };
    }
    return null;
}
