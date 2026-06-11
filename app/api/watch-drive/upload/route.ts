import { NextResponse } from "next/server";
import { Readable } from "stream";
import type { ReadableStream as WebReadableStream } from "stream/web";
import { createWriteStream } from "fs";
import { pipeline } from "stream/promises";
import Busboy from "busboy";
import { getAuthUser } from "@/lib/get-auth-user";
import {
    looksLikeVideoName,
    maxWatchDriveUploadBytes,
    planDriveVideoUpload,
    sanitizeDriveFileName,
} from "@/lib/watch-drive-storage";
import { buildWatchDriveStreamUrl } from "@/lib/watch-drive-url";

export const runtime = "nodejs";
export const maxDuration = 900;

function fileBasename(name: string): string {
    const n = name.trim().replace(/\\/g, "/");
    const i = n.lastIndexOf("/");
    return (i >= 0 ? n.slice(i + 1) : n).trim();
}

function requestOrigin(req: Request): string {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    const proto = req.headers.get("x-forwarded-proto") ?? "http";
    if (host) {
        return `${proto}://${host}`;
    }
    return "http://127.0.0.1:3000";
}

export async function POST(req: Request) {
    const user = await getAuthUser(req);
    if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const contentType = req.headers.get("content-type") || "";
    if (!contentType.toLowerCase().includes("multipart/form-data")) {
        return NextResponse.json(
            { error: "Expected multipart/form-data" },
            { status: 400 },
        );
    }
    const bodyStream = req.body
        ? Readable.fromWeb(req.body as unknown as WebReadableStream)
        : null;
    if (!bodyStream) {
        return NextResponse.json({ error: "Missing body" }, { status: 400 });
    }

    const maxBytes = maxWatchDriveUploadBytes();

    try {
        const result = await new Promise<{
            fileId: string;
            url: string;
            key: string;
        }>((resolve, reject) => {
            let settled = false;
            let handled = false;

            const bb = Busboy({
                headers: { "content-type": contentType },
                limits: { fileSize: maxBytes, files: 1 },
            });

            const settleOnce = (fn: () => void) => {
                if (settled) {
                    return;
                }
                settled = true;
                fn();
            };

            const onAbort = () => {
                try {
                    bb.removeAllListeners();
                    bodyStream.unpipe(bb);
                    bb.destroy();
                    bodyStream.destroy();
                }
                catch {
                    /* ignore */
                }
                settleOnce(() => reject(new Error("ABORTED")));
            };

            req.signal.addEventListener("abort", onAbort, { once: true });
            bodyStream.on("error", onAbort);

            bb.on("file", (_field, file, info) => {
                if (handled) {
                    file.resume();
                    return;
                }
                handled = true;
                const rawFilename = fileBasename(info.filename || "");
                const mime = (info.mimeType || "application/octet-stream").trim();
                const videoOk =
                    mime.startsWith("video/")
                    || mime === "application/octet-stream"
                    || looksLikeVideoName(rawFilename)
                    || looksLikeVideoName(sanitizeDriveFileName(rawFilename));
                if (!videoOk) {
                    file.resume();
                    settleOnce(() => reject(new Error("INVALID_VIDEO_TYPE")));
                    return;
                }

                void (async () => {
                    try {
                        const plan = await planDriveVideoUpload(
                            user.id,
                            rawFilename || "video.mp4",
                        );
                        const out = createWriteStream(plan.absolutePath);
                        file.on("limit", () => {
                            out.destroy();
                            settleOnce(() => reject(new Error("FILE_TOO_LARGE")));
                        });
                        await pipeline(file, out);
                        const origin = requestOrigin(req);
                        const url = buildWatchDriveStreamUrl(origin, plan.fileId);
                        settleOnce(() =>
                            resolve({
                                fileId: plan.fileId,
                                url,
                                key: plan.fileId,
                            }),
                        );
                    }
                    catch (err) {
                        settleOnce(() => reject(err));
                    }
                })();
            });

            bb.on("error", (err) => settleOnce(() => reject(err)));
            bb.on("finish", () => {
                if (!handled) {
                    settleOnce(() => reject(new Error("NO_FILE")));
                }
            });

            bodyStream.pipe(bb);
        });

        return NextResponse.json({
            ok: true,
            url: result.url,
            fileId: result.fileId,
            key: result.key,
        });
    }
    catch (e) {
        const msg = e instanceof Error ? e.message : "UPLOAD_FAILED";
        if (msg === "ABORTED") {
            return NextResponse.json({ error: "Upload cancelled" }, { status: 499 });
        }
        if (msg === "INVALID_VIDEO_TYPE") {
            return NextResponse.json({ error: "Invalid video type" }, { status: 400 });
        }
        if (msg === "FILE_TOO_LARGE") {
            return NextResponse.json({ error: "File too large" }, { status: 413 });
        }
        if (msg === "NO_FILE") {
            return NextResponse.json({ error: "No file in request" }, { status: 400 });
        }
        if (msg.includes("Unexpected end of form")) {
            console.error("watch-drive upload (truncated multipart body?)", e);
            return NextResponse.json(
                {
                    error:
                        "Upload body was cut off (often >10MB without proxyClientMaxBodySize). Restart dev server after next.config change.",
                },
                { status: 413 },
            );
        }
        console.error("watch-drive upload", e);
        return NextResponse.json({ error: "Upload failed" }, { status: 500 });
    }
}
