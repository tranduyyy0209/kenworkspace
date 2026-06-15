import { isR2PublicMoviesUrl } from "@/lib/r2-url";
import {
    hlsUrlFromMp4Url,
    isHlsPlaybackUrl,
    type WatchPlaybackKind,
} from "@/lib/watch-hls-url";

export type CloudPlaybackTarget = {
    url: string;
    kind: WatchPlaybackKind;
    /** Canonical MP4 when the source is an R2 movie URL. */
    mp4Url: string | null;
};

/** Use sibling HLS manifest immediately for R2 MP4 — no round-trip wait. */
export function resolveCloudPlaybackImmediate(url: string): CloudPlaybackTarget {
    if (isHlsPlaybackUrl(url)) {
        return { url, kind: "hls", mp4Url: null };
    }
    if (isR2PublicMoviesUrl(url)) {
        const hlsUrl = hlsUrlFromMp4Url(url);
        if (hlsUrl) {
            return { url: hlsUrl, kind: "hls", mp4Url: url };
        }
        return { url, kind: "progressive", mp4Url: url };
    }
    return { url, kind: "progressive", mp4Url: null };
}
