"use client";

import { useEffect, useRef, type RefObject } from "react";
import { isR2PublicMoviesUrl, r2KeyFromPublicUrl } from "@/lib/r2-url";
import { fetchR2HlsPlaybackStatus } from "@/lib/watch-hls-status-client";
import type { WatchPlaybackKind } from "@/lib/watch-hls-url";

export type HlsPlaybackRestore = {
    time: number;
    playing: boolean;
};

type Args = {
    mp4Url: string | null;
    playbackKind: WatchPlaybackKind | null;
    videoRef: RefObject<HTMLVideoElement | null>;
    fileBuffering: boolean;
    onUpgrade: (hlsUrl: string, restore: HlsPlaybackRestore) => void;
    requestHlsTranscode: (
        key: string,
        mp4Url: string,
        opts?: { quiet?: boolean },
    ) => void;
};

const POLL_MS = 5_000;
const STALL_TRANSCODE_MS = 2_000;

/**
 * While a cloud MP4 plays progressively, poll for a sibling HLS manifest and
 * auto-upgrade. On sustained buffering, kick off server-side HLS packaging.
 */
export function useWatchCloudPlaybackUpgrade({
    mp4Url,
    playbackKind,
    videoRef,
    fileBuffering,
    onUpgrade,
    requestHlsTranscode,
}: Args): void {
    const transcodeRequestedRef = useRef(false);
    const stallSinceRef = useRef(0);
    const upgradedRef = useRef(false);

    const r2Key =
        mp4Url && isR2PublicMoviesUrl(mp4Url)
            ? r2KeyFromPublicUrl(mp4Url)
            : null;

    useEffect(() => {
        transcodeRequestedRef.current = false;
        stallSinceRef.current = 0;
        upgradedRef.current = false;
    }, [mp4Url]);

    useEffect(() => {
        if (playbackKind !== "progressive" || !mp4Url || !r2Key) {
            return;
        }

        let cancelled = false;

        const tryUpgrade = async () => {
            if (cancelled || upgradedRef.current) {
                return;
            }
            const status = await fetchR2HlsPlaybackStatus(mp4Url);
            if (cancelled || upgradedRef.current || !status?.hlsUrl) {
                return;
            }
            const v = videoRef.current;
            upgradedRef.current = true;
            onUpgrade(status.hlsUrl, {
                time: v?.currentTime ?? 0,
                playing: Boolean(v && !v.paused),
            });
        };

        void tryUpgrade();
        const id = window.setInterval(() => void tryUpgrade(), POLL_MS);
        return () => {
            cancelled = true;
            window.clearInterval(id);
        };
    }, [mp4Url, onUpgrade, playbackKind, r2Key, videoRef]);

    useEffect(() => {
        if (playbackKind !== "progressive" || !mp4Url || !r2Key) {
            stallSinceRef.current = 0;
            return;
        }
        if (!fileBuffering) {
            stallSinceRef.current = 0;
            return;
        }
        if (!stallSinceRef.current) {
            stallSinceRef.current = Date.now();
        }
        const id = window.setInterval(() => {
            if (!stallSinceRef.current || transcodeRequestedRef.current) {
                return;
            }
            if (Date.now() - stallSinceRef.current < STALL_TRANSCODE_MS) {
                return;
            }
            transcodeRequestedRef.current = true;
            requestHlsTranscode(r2Key, mp4Url, { quiet: true });
        }, 400);
        return () => window.clearInterval(id);
    }, [fileBuffering, mp4Url, playbackKind, r2Key, requestHlsTranscode]);

    useEffect(() => {
        if (playbackKind !== "progressive" || !mp4Url || !r2Key) {
            return;
        }
        let cancelled = false;
        void (async () => {
            const status = await fetchR2HlsPlaybackStatus(mp4Url);
            if (
                cancelled
                || transcodeRequestedRef.current
                || !status?.transcodeRecommended
            ) {
                return;
            }
            transcodeRequestedRef.current = true;
            requestHlsTranscode(r2Key, mp4Url, { quiet: true });
        })();
        return () => {
            cancelled = true;
        };
    }, [mp4Url, playbackKind, r2Key, requestHlsTranscode]);
}
