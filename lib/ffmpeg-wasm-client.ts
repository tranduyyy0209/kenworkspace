"use client";

import { FFmpeg } from "@ffmpeg/ffmpeg";
import { toBlobURL } from "@ffmpeg/util";

const CORE_VERSION = "0.12.6";
const CORE_BASE_URL = `https://unpkg.com/@ffmpeg/core@${CORE_VERSION}/dist/umd`;

let ffmpegInstance: FFmpeg | null = null;
let loadPromise: Promise<FFmpeg> | null = null;

export async function getFfmpegWasm(): Promise<FFmpeg> {
    if (ffmpegInstance) {
        return ffmpegInstance;
    }
    if (loadPromise) {
        return loadPromise;
    }
    loadPromise = (async () => {
        const ff = new FFmpeg();
        const [coreURL, wasmURL] = await Promise.all([
            toBlobURL(`${CORE_BASE_URL}/ffmpeg-core.js`, "text/javascript"),
            toBlobURL(`${CORE_BASE_URL}/ffmpeg-core.wasm`, "application/wasm"),
        ]);
        await ff.load({ coreURL, wasmURL });
        ffmpegInstance = ff;
        return ff;
    })();
    try {
        return await loadPromise;
    }
    catch (e) {
        loadPromise = null;
        throw e;
    }
}
