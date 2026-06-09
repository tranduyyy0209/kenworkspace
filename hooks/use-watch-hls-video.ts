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
                });
                hls.loadSource(src);
                hls.attachMedia(video);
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
