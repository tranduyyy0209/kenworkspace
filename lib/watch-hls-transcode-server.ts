import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";
import ffmpegInstaller from "@ffmpeg-installer/ffmpeg";
import ffmpeg from "fluent-ffmpeg";
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getR2Client } from "@/lib/r2-client";
import { buildR2PublicUrl, R2_BUCKET } from "@/lib/r2-url";
import {
    hlsManifestKeyFromVideoKey,
    hlsPrefixFromVideoKey,
    WATCH_HLS_TRANSCODE_MIN_BYTES,
} from "@/lib/watch-hls-url";

export const WATCH_HLS_SEGMENT_SECONDS = 6;

ffmpeg.setFfmpegPath(ffmpegInstaller.path);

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

function runFfmpegHlsCopy(inputPath: string, outputDir: string): Promise<void> {
    return new Promise((resolve, reject) => {
        ffmpeg(inputPath)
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
    for (const name of files) {
        const body = readFileSync(join(dir, name));
        await client.send(new PutObjectCommand({
            Bucket: R2_BUCKET,
            Key: `${prefixKey}/${name}`,
            Body: body,
            ContentType: contentTypeForHlsFile(name),
        }));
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
    const inputPath = join(workDir, "source.mp4");
    const hlsDir = join(workDir, "hls");
    mkdirSync(hlsDir, { recursive: true });

    try {
        await downloadR2ObjectToFile(sourceKey, inputPath);
        if (!existsSync(inputPath)) {
            throw new Error("DOWNLOAD_FAILED");
        }
        await runFfmpegHlsCopy(inputPath, hlsDir);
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
