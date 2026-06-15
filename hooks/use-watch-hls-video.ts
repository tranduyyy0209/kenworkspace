"use client";

import { useEffect, type RefObject } from "react";
import Hls from "hls.js";
import type { WatchPlaybackKind } from "@/lib/watch-hls-url";

export function useWatchHlsVideo(
    videoRef: RefObject<HTMLVideoElement | null>,
    src: string | null,
    kind: WatchPlaybackKind | null,
) {
    useEffect(() => {
        const video = videoRef.current;
        if (!video || !src || !kind) {
            return;
        }

        if (kind === "hls") {
            if (Hls.isSupported()) {
                const hls = new Hls({
                    enableWorker: true,
                    lowLatencyMode: false,
                    startFragPrefetch: true,
                    maxBufferLength: 90,
                    maxMaxBufferLength: 300,
                    maxBufferSize: 120 * 1000 * 1000,
                    backBufferLength: 90,
                    maxBufferHole: 1.2,
                    nudgeMaxRetry: 10,
                    highBufferWatchdogPeriod: 4,
                    startLevel: -1,
                });
                hls.loadSource(src);
                hls.attachMedia(video);
                hls.on(Hls.Events.ERROR, (_event, data) => {
                    if (!data.fatal) {
                        return;
                    }
                    if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
                        hls.startLoad();
                        return;
                    }
                    if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
                        hls.recoverMediaError();
                    }
                });
                return () => {
                    hls.destroy();
                };
            }
            if (video.canPlayType("application/vnd.apple.mpegurl")) {
                video.src = src;
                return () => {
                    video.removeAttribute("src");
                    video.load();
                };
            }
            return;
        }

        video.src = src;
        return () => {
            video.removeAttribute("src");
            video.load();
        };
    }, [src, kind, videoRef]);
}
