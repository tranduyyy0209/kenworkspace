/** Playlist + player URLs for movies stored in the local Drive sync folder. */

export const WATCH_DRIVE_STREAM_PATH = "/api/watch-drive/stream/";

export function isWatchDriveStreamUrl(raw: string): boolean {
    const trimmed = raw.trim();
    if (!trimmed) {
        return false;
    }
    try {
        const path = trimmed.startsWith("http")
            ? new URL(trimmed).pathname
            : trimmed.startsWith("/")
              ? trimmed
              : `/${trimmed}`;
        return path.startsWith(WATCH_DRIVE_STREAM_PATH)
            && path.length > WATCH_DRIVE_STREAM_PATH.length;
    }
    catch {
        return false;
    }
}

/** `userId/uuid-filename.mp4` from a stream URL. */
export function driveFileIdFromStreamUrl(raw: string): string | null {
    try {
        const path = raw.trim().startsWith("http")
            ? new URL(raw.trim()).pathname
            : raw.trim().startsWith("/")
              ? raw.trim()
              : `/${raw.trim()}`;
        if (!path.startsWith(WATCH_DRIVE_STREAM_PATH)) {
            return null;
        }
        const id = path.slice(WATCH_DRIVE_STREAM_PATH.length).replace(/^\/+/, "");
        if (!id || id.includes("..")) {
            return null;
        }
        const segments = id.split("/").filter(Boolean);
        if (segments.length < 2) {
            return null;
        }
        return segments.join("/");
    }
    catch {
        return null;
    }
}

export function buildWatchDriveStreamUrl(origin: string, fileId: string): string {
    const base = origin.replace(/\/$/, "");
    const clean = fileId.replace(/^\/+/, "");
    return `${base}${WATCH_DRIVE_STREAM_PATH}${clean}`;
}

/** Remove token before syncing to other peers (each peer adds their own). */
export function stripWatchDriveStreamAuth(url: string): string {
    if (!isWatchDriveStreamUrl(url)) {
        return url;
    }
    try {
        const u = new URL(url, "http://127.0.0.1");
        u.searchParams.delete("access_token");
        return u.toString();
    }
    catch {
        return url;
    }
}

/** `<video>` cannot send Bearer — append session token for same-origin stream routes. */
export function withWatchDriveStreamAuth(
    url: string,
    accessToken: string | null | undefined,
): string {
    if (!accessToken?.trim() || !isWatchDriveStreamUrl(url)) {
        return url;
    }
    try {
        const u = new URL(url, typeof window !== "undefined" ? window.location.origin : "http://127.0.0.1:3000");
        if (!u.searchParams.has("access_token")) {
            u.searchParams.set("access_token", accessToken.trim());
        }
        return u.toString();
    }
    catch {
        return url;
    }
}
