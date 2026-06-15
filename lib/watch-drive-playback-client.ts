"use client";

import { getAuthToken } from "@/lib/auth-context";
import { isR2PublicMoviesUrl } from "@/lib/r2-url";
import { resolveCloudPlaybackImmediate } from "@/lib/watch-cloud-playback-resolve";
import { isWatchDriveStreamUrl, withWatchDriveStreamAuth } from "@/lib/watch-drive-url";
import { resolveR2HlsPlaybackIfReady } from "@/lib/watch-hls-status-client";
import {
    hlsManifestExists,
    isHlsPlaybackUrl,
    resolveWatchPlaybackUrl,
    type WatchPlaybackKind,
} from "@/lib/watch-hls-url";

function withDriveAuth(
    url: string,
    kind: WatchPlaybackKind,
): { url: string; kind: WatchPlaybackKind } {
    if (isWatchDriveStreamUrl(url)) {
        return {
            url: withWatchDriveStreamAuth(url, getAuthToken()),
            kind,
        };
    }
    return { url, kind };
}

export async function resolveWatchPlaybackUrlClient(
    url: string,
): Promise<{ url: string; kind: WatchPlaybackKind }> {
    if (isWatchDriveStreamUrl(url)) {
        const resolved = await resolveWatchPlaybackUrl(url);
        return withDriveAuth(resolved.url, resolved.kind);
    }

    if (isHlsPlaybackUrl(url)) {
        return { url, kind: "hls" };
    }

    if (isR2PublicMoviesUrl(url)) {
        const fromApi = await resolveR2HlsPlaybackIfReady(url);
        if (fromApi) {
            return fromApi;
        }
        const immediate = resolveCloudPlaybackImmediate(url);
        if (immediate.kind === "hls") {
            const exists = await hlsManifestExists(immediate.url);
            if (exists) {
                return { url: immediate.url, kind: "hls" };
            }
        }
        return { url, kind: "progressive" };
    }

    const resolved = await resolveWatchPlaybackUrl(url);
    return withDriveAuth(resolved.url, resolved.kind);
}

/** Synchronous best URL — prefer HLS sibling for R2 MP4 without network. */
export function resolveWatchPlaybackUrlImmediate(
    url: string,
): { url: string; kind: WatchPlaybackKind; mp4Url: string | null } {
    if (isWatchDriveStreamUrl(url)) {
        return {
            url: withWatchDriveStreamAuth(url, getAuthToken()),
            kind: "progressive",
            mp4Url: null,
        };
    }
    if (isHlsPlaybackUrl(url)) {
        return { url, kind: "hls", mp4Url: null };
    }
    const target = resolveCloudPlaybackImmediate(url);
    return {
        url: target.url,
        kind: target.kind,
        mp4Url: target.mp4Url,
    };
}
