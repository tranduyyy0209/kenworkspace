import { statSync } from "fs";
import { Readable } from "stream";
import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import {
    mimeForVideoPath,
    openWatchDriveReadStream,
    resolveWatchDriveFilePath,
} from "@/lib/watch-drive-storage";

export const runtime = "nodejs";
export const maxDuration = 300;

type Ctx = { params: Promise<{ path: string[] }> };

export async function GET(req: Request, ctx: Ctx) {
    const user = await getAuthUser(req);
    if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { path: segments } = await ctx.params;
    if (!Array.isArray(segments) || segments.length < 2) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const fileId = segments.map((s) => decodeURIComponent(s)).join("/");
    const filePath = resolveWatchDriveFilePath(fileId);
    if (!filePath) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    let size = 0;
    try {
        size = statSync(filePath).size;
    }
    catch {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const contentType = mimeForVideoPath(filePath);
    const range = req.headers.get("range");

    if (range) {
        const m = /^bytes=(\d*)-(\d*)$/i.exec(range.trim());
        if (!m) {
            return new NextResponse(null, {
                status: 416,
                headers: { "Content-Range": `bytes */${size}` },
            });
        }
        const start = m[1] ? parseInt(m[1], 10) : 0;
        const end = m[2] ? parseInt(m[2], 10) : size - 1;
        if (
            Number.isNaN(start)
            || Number.isNaN(end)
            || start > end
            || start >= size
        ) {
            return new NextResponse(null, {
                status: 416,
                headers: { "Content-Range": `bytes */${size}` },
            });
        }
        const safeEnd = Math.min(end, size - 1);
        const chunk = safeEnd - start + 1;
        const nodeStream = openWatchDriveReadStream(filePath, start, safeEnd);
        const webStream = Readable.toWeb(nodeStream) as ReadableStream;
        return new NextResponse(webStream, {
            status: 206,
            headers: {
                "Content-Type": contentType,
                "Content-Length": String(chunk),
                "Content-Range": `bytes ${start}-${safeEnd}/${size}`,
                "Accept-Ranges": "bytes",
                "Cache-Control": "private, max-age=3600",
            },
        });
    }

    const nodeStream = openWatchDriveReadStream(filePath, 0, size - 1);
    const webStream = Readable.toWeb(nodeStream) as ReadableStream;
    return new NextResponse(webStream, {
        status: 200,
        headers: {
            "Content-Type": contentType,
            "Content-Length": String(size),
            "Accept-Ranges": "bytes",
            "Cache-Control": "private, max-age=3600",
        },
    });
}
