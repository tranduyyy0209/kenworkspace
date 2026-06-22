import "server-only";

import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export type TtsDiskCacheKey = {
  text: string;
  voice: string;
  model: string;
  speed: number;
};

function hashTtsInput(input: TtsDiskCacheKey): string {
  return createHash("sha256")
    .update(
      `${input.model}\0${input.voice}\0${input.speed.toFixed(3)}\0${input.text}`,
    )
    .digest("hex");
}

function cacheDir(): string {
  const override = process.env.OPENAI_TTS_CACHE_DIR?.trim();
  if (override) return override;
  return path.join(process.cwd(), ".data", "openai-tts-cache");
}

function cacheFilePath(input: TtsDiskCacheKey): string {
  return path.join(cacheDir(), `${hashTtsInput(input)}.mp3`);
}

export function isOpenAiTtsDiskCacheEnabled(): boolean {
  return process.env.OPENAI_TTS_DISK_CACHE !== "0";
}

export async function readOpenAiTtsDiskCache(
  input: TtsDiskCacheKey,
): Promise<Buffer | null> {
  if (!isOpenAiTtsDiskCacheEnabled()) return null;
  try {
    return await readFile(cacheFilePath(input));
  } catch {
    return null;
  }
}

export async function writeOpenAiTtsDiskCache(
  input: TtsDiskCacheKey,
  buffer: Buffer,
): Promise<void> {
  if (!isOpenAiTtsDiskCacheEnabled() || buffer.length <= 0) return;
  try {
    const file = cacheFilePath(input);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, buffer);
  } catch (err) {
    console.warn("openai-tts-disk-cache: write failed", err);
  }
}
