"use client";

import { useEffect, useRef, type RefObject } from "react";

const STALL_SHOW_MS = 3_000;
const ADVANCE_EPSILON_SEC = 0.06;
const TICK_MS = 450;

/**
 * Show buffering only when playback time stops advancing — not on every
 * brief HTMLMediaElement "waiting" event (common with HLS + seek).
 */
export function useWatchPlaybackStall(
    videoRef: RefObject<HTMLVideoElement | null>,
    playing: boolean,
    enabled: boolean,
    onStalled: (stalled: boolean) => void,
): void {
    const lastSampleRef = useRef({ time: 0, at: Date.now() });

    useEffect(() => {
        if (!enabled) {
            lastSampleRef.current = { time: 0, at: Date.now() };
            onStalled(false);
            return;
        }

        const id = window.setInterval(() => {
            const v = videoRef.current;
            if (!v || !playing || v.paused || v.ended) {
                lastSampleRef.current = {
                    time: v?.currentTime ?? 0,
                    at: Date.now(),
                };
                onStalled(false);
                return;
            }

            const now = Date.now();
            const t = v.currentTime;
            if (t > lastSampleRef.current.time + ADVANCE_EPSILON_SEC) {
                lastSampleRef.current = { time: t, at: now };
                onStalled(false);
                return;
            }

            const stalledFor = now - lastSampleRef.current.at;
            const lowBuffer =
                v.readyState < HTMLMediaElement.HAVE_FUTURE_DATA;
            onStalled(
                stalledFor >= STALL_SHOW_MS
                && (lowBuffer || stalledFor >= STALL_SHOW_MS + 1_500),
            );
        }, TICK_MS);

        return () => window.clearInterval(id);
    }, [enabled, onStalled, playing, videoRef]);

    useEffect(() => {
        lastSampleRef.current = { time: 0, at: Date.now() };
        onStalled(false);
    }, [enabled, onStalled]);
}
