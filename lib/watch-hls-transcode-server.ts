import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";
import type FfmpegCommandFactory from "fluent-ffmpeg";
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getR2Client } from "@/lib/r2-client";
import { buildR2PublicUrl, R2_BUCKET } from "@/lib/r2-url";
import {
    hlsManifestKeyFromVideoKey,
    hlsPrefixFromVideoKey,
    WATCH_HLS_TRANSCODE_MIN_BYTES,
} from "@/lib/watch-hls-url";

/** Longer segments → fewer R2 uploads for feature-length movies. */
export const WATCH_HLS_SEGMENT_SECONDS = 10;

const HLS_UPLOAD_BATCH = 10;

/**
 * ffmpeg is loaded only when a video is packaged. The 37 MB binary is left out
 * of the Netlify bundle (next.config.ts): a whole movie cannot be packaged in a
 * 30 s function anyway, so packaging runs where the app runs locally.
 */
let ffmpegPromise: Promise<typeof FfmpegCommandFactory> | null = null;
function loadFfmpeg(): Promise<typeof FfmpegCommandFactory> {
    ffmpegPromise ??= (async () => {
        try {
            const [{ default: installer }, { default: ffmpeg }] = await Promise.all([
                import("@ffmpeg-installer/ffmpeg"),
                import("fluent-ffmpeg"),
            ]);
            ffmpeg.setFfmpegPath(installer.path);
            return ffmpeg;
        }
        catch {
            ffmpegPromise = null;
            throw new Error("FFMPEG_UNAVAILABLE");
        }
    })();
    return ffmpegPromise;
}

function contentTypeForHlsFile(name: string): string {
    if (name.endsWith(".m3u8")) {
        return "application/vnd.apple.mpegurl";
    }
    if (name.endsWith(".ts")) {
        return "video/mp2t";
    }
    return "application/octet-stream";
}

export async function r2ObjectExists(key: string): Promise<boolean> {
    const client = getR2Client();
    try {
        await client.send(new HeadObjectCommand({ Bucket: R2_BUCKET, Key: key }));
        return true;
    }
    catch {
        return false;
    }
}

async function downloadR2ObjectToFile(key: string, destPath: string): Promise<void> {
    const client = getR2Client();
    const res = await client.send(new GetObjectCommand({ Bucket: R2_BUCKET, Key: key }));
    if (!res.Body) {
        throw new Error("R2_EMPTY_BODY");
    }
    await pipeline(res.Body as Readable, createWriteStream(destPath));
}

async function runFfmpegHlsCopy(input: string, outputDir: string): Promise<void> {
    const isRemote = /^https?:\/\//i.test(input);
    const ffmpeg = await loadFfmpeg();
    return new Promise((resolve, reject) => {
        const cmd = ffmpeg(input);
        if (isRemote) {
            cmd.inputOptions([
                "-reconnect",
                "1",
                "-reconnect_streamed",
                "1",
                "-reconnect_delay_max",
                "5",
            ]);
        }
        cmd
            .outputOptions([
                "-c",
                "copy",
                "-f",
                "hls",
                "-hls_time",
                String(WATCH_HLS_SEGMENT_SECONDS),
                "-hls_playlist_type",
                "vod",
                "-hls_segment_filename",
                join(outputDir, "seg%03d.ts"),
            ])
            .output(join(outputDir, "index.m3u8"))
            .on("end", () => resolve())
            .on("error", (err) => reject(err))
            .run();
    });
}

async function uploadHlsDirectory(prefixKey: string, dir: string): Promise<void> {
    const client = getR2Client();
    const files = readdirSync(dir);
    for (let i = 0; i < files.length; i += HLS_UPLOAD_BATCH) {
        const batch = files.slice(i, i + HLS_UPLOAD_BATCH);
        await Promise.all(
            batch.map(async (name) => {
                const body = readFileSync(join(dir, name));
                await client.send(new PutObjectCommand({
                    Bucket: R2_BUCKET,
                    Key: `${prefixKey}/${name}`,
                    Body: body,
                    ContentType: contentTypeForHlsFile(name),
                }));
            }),
        );
    }
}

export async function transcodeR2VideoToHls(
    sourceKey: string,
): Promise<{ hlsUrl: string; manifestKey: string; skipped?: false } | { skipped: true; reason: string }> {
    const manifestKey = hlsManifestKeyFromVideoKey(sourceKey);
    if (await r2ObjectExists(manifestKey)) {
        return { hlsUrl: buildR2PublicUrl(manifestKey), manifestKey };
    }

    const client = getR2Client();
    const head = await client.send(new HeadObjectCommand({ Bucket: R2_BUCKET, Key: sourceKey }));
    const size = head.ContentLength ?? 0;
    if (size > 0 && size < WATCH_HLS_TRANSCODE_MIN_BYTES) {
        return { skipped: true, reason: "too_small" };
    }

    const workDir = join(tmpdir(), `watch-hls-${randomUUID()}`);
    const hlsDir = join(workDir, "hls");
    mkdirSync(hlsDir, { recursive: true });

    const publicUrl = buildR2PublicUrl(sourceKey);
    const localInputPath = join(workDir, "source.mp4");

    try {
        try {
            await runFfmpegHlsCopy(publicUrl, hlsDir);
        }
        catch {
            await downloadR2ObjectToFile(sourceKey, localInputPath);
            if (!existsSync(localInputPath)) {
                throw new Error("DOWNLOAD_FAILED");
            }
            await runFfmpegHlsCopy(localInputPath, hlsDir);
        }

        const prefixKey = hlsPrefixFromVideoKey(sourceKey);
        await uploadHlsDirectory(prefixKey, hlsDir);
        return { hlsUrl: buildR2PublicUrl(manifestKey), manifestKey };
    }
    finally {
        try {
            rmSync(workDir, { recursive: true, force: true });
        }
        catch {
            /* ignore */
        }
    }
}
