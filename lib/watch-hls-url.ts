/** Minimum source size before server HLS segmenting is worth the effort. */
/** Feature-length cloud files — HLS avoids progressive MP4 buffering on seek. */
export const WATCH_HLS_TRANSCODE_MIN_BYTES = 40_000_000;

export type WatchPlaybackKind = "progressive" | "hls";

export function isHlsPlaybackUrl(url: string): boolean {
    try {
        return new URL(url).pathname.toLowerCase().endsWith(".m3u8");
    }
    catch {
        return /\.m3u8(\?|$)/i.test(url);
    }
}

export function playbackKindFromUrl(url: string): WatchPlaybackKind {
    return isHlsPlaybackUrl(url) ? "hls" : "progressive";
}

/** Derive sibling HLS manifest URL from an R2 MP4 URL. */
export function hlsUrlFromMp4Url(mp4Url: string): string | null {
    try {
        const u = new URL(mp4Url);
        if (!/\.(mp4|m4v|mov)$/i.test(u.pathname)) {
            return null;
        }
        const path = u.pathname.replace(/\.[a-z0-9]{1,8}$/i, "-hls/index.m3u8");
        return `${u.origin}${path}`;
    }
    catch {
        return null;
    }
}

export function hlsManifestKeyFromVideoKey(videoKey: string): string {
    const withoutExt = videoKey.replace(/\.[a-z0-9]{1,8}$/i, "");
    return `${withoutExt}-hls/index.m3u8`;
}

export function hlsPrefixFromVideoKey(videoKey: string): string {
    const withoutExt = videoKey.replace(/\.[a-z0-9]{1,8}$/i, "");
    return `${withoutExt}-hls`;
}

export function shouldTranscodeToHls(file: File): boolean {
    if (file.size < WATCH_HLS_TRANSCODE_MIN_BYTES) {
        return false;
    }
    return /\.(mp4|m4v|mov)$/i.test(file.name);
}

export async function hlsManifestExists(hlsUrl: string): Promise<boolean> {
    try {
        let res = await fetch(hlsUrl, { method: "HEAD" });
        if (res.ok) {
            return true;
        }
        res = await fetch(hlsUrl, {
            method: "GET",
            headers: { Range: "bytes=0-64" },
        });
        return res.ok || res.status === 206;
    }
    catch {
        return false;
    }
}

/** Prefer HLS when a sibling manifest already exists on R2. */
export async function resolveWatchPlaybackUrl(
    url: string,
): Promise<{ url: string; kind: WatchPlaybackKind }> {
    if (isHlsPlaybackUrl(url)) {
        return { url, kind: "hls" };
    }
    const hlsUrl = hlsUrlFromMp4Url(url);
    if (hlsUrl && await hlsManifestExists(hlsUrl)) {
        return { url: hlsUrl, kind: "hls" };
    }
    return { url, kind: "progressive" };
}
