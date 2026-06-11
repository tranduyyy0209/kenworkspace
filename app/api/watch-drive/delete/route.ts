import { unlink } from "fs/promises";
import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { resolveWatchDriveFilePath } from "@/lib/watch-drive-storage";
import { driveFileIdFromStreamUrl } from "@/lib/watch-drive-url";

export const runtime = "nodejs";

export async function DELETE(req: Request) {
    const user = await getAuthUser(req);
    if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const body = await req.json().catch(() => ({}));
    const rawFileId =
        typeof body?.fileId === "string"
            ? body.fileId.trim()
            : typeof body?.key === "string"
              ? body.key.trim()
              : typeof body?.url === "string"
                ? driveFileIdFromStreamUrl(body.url) ?? ""
                : "";
    if (!rawFileId) {
        return NextResponse.json({ error: "fileId required" }, { status: 400 });
    }

    const filePath = resolveWatchDriveFilePath(rawFileId);
    if (!filePath) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    try {
        await unlink(filePath);
        return NextResponse.json({ ok: true });
    }
    catch (e) {
        console.error("watch-drive delete", e);
        return NextResponse.json({ error: "Delete failed" }, { status: 500 });
    }
}
