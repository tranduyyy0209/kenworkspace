"use client";

import { getAuthToken } from "@/lib/auth-context";
import { isWatchDriveStreamUrl, withWatchDriveStreamAuth } from "@/lib/watch-drive-url";
import {
    resolveWatchPlaybackUrl,
    type WatchPlaybackKind,
} from "@/lib/watch-hls-url";

export async function resolveWatchPlaybackUrlClient(
    url: string,
): Promise<{ url: string; kind: WatchPlaybackKind }> {
    const resolved = await resolveWatchPlaybackUrl(url);
    if (isWatchDriveStreamUrl(resolved.url)) {
        return {
            url: withWatchDriveStreamAuth(resolved.url, getAuthToken()),
            kind: resolved.kind,
        };
    }
    return resolved;
}
