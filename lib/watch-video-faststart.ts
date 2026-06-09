"use client";

import { fetchFile } from "@ffmpeg/util";
import { getFfmpegWasm } from "@/lib/ffmpeg-wasm-client";

/** ffmpeg.wasm remux is memory-heavy — skip faststart above this size. */
export const WATCH_FASTSTART_MAX_BYTES = 800_000_000;

export type WatchPrepareProgress = (percent: number) => void;

export function shouldApplyMp4Faststart(file: File): boolean {
    if (file.size <= 0 || file.size > WATCH_FASTSTART_MAX_BYTES) {
        return false;
    }
    return /\.(mp4|m4v|mov)$/i.test(file.name);
}

/** Remux MP4/MOV with moov at front — no re-encode, faster cloud playback start. */
export async function applyMp4Faststart(
    input: File,
    onProgress?: WatchPrepareProgress,
): Promise<File> {
    const ff = await getFfmpegWasm();

    const handleProgress = ({ progress }: { progress: number }) => {
        if (!onProgress) {
            return;
        }
        const clamped = Math.max(0, Math.min(1, progress));
        onProgress(Math.round(clamped * 100));
    };
    ff.on("progress", handleProgress);

    try {
        await ff.writeFile("input.mp4", await fetchFile(input));
        await ff.exec([
            "-i",
            "input.mp4",
            "-c",
            "copy",
            "-movflags",
            "+faststart",
            "output.mp4",
        ]);
        const out = await ff.readFile("output.mp4");
        const bytes = typeof out === "string" ? new TextEncoder().encode(out) : out;
        const blob = new Blob([bytes as BlobPart], { type: "video/mp4" });
        const name = /\.(mp4|m4v|mov)$/i.test(input.name)
            ? input.name.replace(/\.(m4v|mov)$/i, ".mp4")
            : `${input.name.replace(/\.[^.]+$/, "") || "video"}.mp4`;
        return new File([blob], name, { type: "video/mp4" });
    }
    finally {
        ff.off("progress", handleProgress);
        try {
            await ff.deleteFile("input.mp4");
        }
        catch {
            /* ignore */
        }
        try {
            await ff.deleteFile("output.mp4");
        }
        catch {
            /* ignore */
        }
    }
}
