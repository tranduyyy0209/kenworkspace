import { NextResponse } from "next/server";
import { existsSync } from "fs";
import { access, constants, mkdir } from "fs/promises";
import { getAuthUser } from "@/lib/get-auth-user";
import {
    getWatchDriveMoviesDir,
    WATCH_DRIVE_MOVIES_DIR_ENV,
} from "@/lib/watch-drive-storage";

export const runtime = "nodejs";

export async function GET(req: Request) {
    const user = await getAuthUser(req);
    if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const dir = getWatchDriveMoviesDir();
    const fromEnv = Boolean(process.env[WATCH_DRIVE_MOVIES_DIR_ENV]?.trim());
    let writable = false;
    try {
        if (!existsSync(dir)) {
            await mkdir(dir, { recursive: true });
        }
        await access(dir, constants.W_OK);
        writable = true;
    }
    catch {
        writable = false;
    }
    return NextResponse.json({
        ok: writable,
        fromEnv,
        /** Folder name only — not the full path (privacy). */
        folderLabel: fromEnv ? "WATCH_DRIVE_MOVIES_DIR" : "data/watch-drive-movies",
    });
}
