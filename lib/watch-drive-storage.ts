import { createReadStream, existsSync } from "fs";
import fs from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";

export const WATCH_DRIVE_MOVIES_DIR_ENV = "WATCH_DRIVE_MOVIES_DIR";
const MAX_FILENAME_LEN = 120;
const MAX_BYTES = 20_000_000_000;

export function getWatchDriveMoviesDir(): string {
    const fromEnv = process.env[WATCH_DRIVE_MOVIES_DIR_ENV]?.trim();
    if (fromEnv) {
        return path.resolve(fromEnv);
    }
    return path.resolve(process.cwd(), "data", "watch-drive-movies");
}

function fileBasename(name: string): string {
    const n = name.trim().replace(/\\/g, "/");
    const i = n.lastIndexOf("/");
    return (i >= 0 ? n.slice(i + 1) : n).trim();
}

export function sanitizeDriveFileName(name: string): string {
    const base = fileBasename(name).replace(/\s+/g, "-");
    const safe = base.replace(/[^a-zA-Z0-9._-]/g, "");
    if (!safe) {
        return "video.mp4";
    }
    if (safe.length <= MAX_FILENAME_LEN) {
        return safe;
    }
    const extMatch = /\.([a-z0-9]{1,8})$/i.exec(safe);
    if (extMatch) {
        const ext = extMatch[0];
        const maxBase = MAX_FILENAME_LEN - ext.length;
        if (maxBase >= 8) {
            return safe.slice(0, maxBase) + ext;
        }
        return `${safe.slice(0, 8)}${ext}`.slice(0, MAX_FILENAME_LEN);
    }
    return safe.slice(0, MAX_FILENAME_LEN);
}

export function looksLikeVideoName(name: string): boolean {
    return /\.(mkv|webm|mp4|mov|m4v)$/i.test(name || "");
}

export function maxWatchDriveUploadBytes(): number {
    return MAX_BYTES;
}

export async function ensureUserWatchDriveDir(userId: string): Promise<string> {
    const base = getWatchDriveMoviesDir();
    const userDir = path.join(base, userId.trim());
    await fs.mkdir(userDir, { recursive: true });
    return userDir;
}

export function buildDriveFileId(userId: string, storedName: string): string {
    return `${userId.trim()}/${storedName}`;
}

/** Resolve `userId/uuid-name.mp4` to an absolute path under the Drive movies root. */
export function resolveWatchDriveFilePath(fileId: string): string | null {
    const trimmed = fileId.trim().replace(/^\/+/, "");
    if (!trimmed || trimmed.includes("..")) {
        return null;
    }
    const segments = trimmed.split("/").filter(Boolean);
    if (segments.length < 2) {
        return null;
    }
    const base = path.resolve(getWatchDriveMoviesDir());
    const resolved = path.resolve(base, ...segments);
    if (resolved !== base && !resolved.startsWith(`${base}${path.sep}`)) {
        return null;
    }
    if (!existsSync(resolved)) {
        return null;
    }
    return resolved;
}

export function mimeForVideoPath(filePath: string): string {
    const ext = path.extname(filePath).toLowerCase();
    switch (ext) {
        case ".mp4":
        case ".m4v":
            return "video/mp4";
        case ".webm":
            return "video/webm";
        case ".mov":
            return "video/quicktime";
        case ".mkv":
            return "video/x-matroska";
        default:
            return "application/octet-stream";
    }
}

export async function planDriveVideoUpload(
    userId: string,
    originalName: string,
): Promise<{ fileId: string; absolutePath: string; storedName: string }> {
    const userDir = await ensureUserWatchDriveDir(userId);
    const storedName = `${randomUUID()}-${sanitizeDriveFileName(originalName)}`;
    const absolutePath = path.join(userDir, storedName);
    const fileId = buildDriveFileId(userId, storedName);
    return { fileId, absolutePath, storedName };
}

export function openWatchDriveReadStream(
    filePath: string,
    start: number,
    end: number,
) {
    return createReadStream(filePath, { start, end });
}
