import { execFile } from "node:child_process";
import { mkdtemp, rename, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const FFMPEG = "ffmpeg";

/** macOS `say` uses words-per-minute; ~175 ≈ normal speech. */
export const MACOS_SAY_BASE_RATE = 175;

/** Pause between sentences inside one TTS clip (seconds). */
const SENTENCE_PAUSE_SEC = 0.85;

export function isMacosSystemTtsAvailable(): boolean {
  return process.platform === "darwin";
}

function splitSpokenSentences(text: string): string[] {
  const parts =
    text.match(/[^.!?]+[.!?]?/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
  return parts.length ? parts : [text.trim()];
}

async function sayToMp3(
  text: string,
  opts: { voice: string; rate: number; outPath: string },
): Promise<void> {
  const aiffPath = opts.outPath.replace(/\.mp3$/i, ".aiff");
  await execFileAsync(
    "say",
    ["-v", opts.voice, "-r", String(opts.rate), "-o", aiffPath, text],
    { timeout: 120_000, maxBuffer: 4 * 1024 * 1024 },
  );
  try {
    await execFileAsync(
      FFMPEG,
      [
        "-nostdin",
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-i",
        aiffPath,
        "-codec:a",
        "libmp3lame",
        "-q:a",
        "4",
        opts.outPath,
      ],
      { timeout: 60_000 },
    );
  } finally {
    await unlink(aiffPath).catch(() => {});
  }
}

async function concatMp3WithPauses(
  partPaths: string[],
  outPath: string,
  pauseSec: number,
): Promise<void> {
  if (partPaths.length === 1) {
    await rename(partPaths[0]!, outPath);
    return;
  }

  const workDir = path.dirname(partPaths[0]!);
  const silencePath = path.join(workDir, "silence.mp3");
  await execFileAsync(
    FFMPEG,
    [
      "-nostdin",
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-f",
      "lavfi",
      "-i",
      "anullsrc=r=22050:cl=mono",
      "-t",
      String(pauseSec),
      "-codec:a",
      "libmp3lame",
      "-q:a",
      "4",
      silencePath,
    ],
    { timeout: 30_000 },
  );

  const listPath = path.join(workDir, "concat.txt");
  const lines: string[] = [];
  for (let i = 0; i < partPaths.length; i++) {
    lines.push(`file '${partPaths[i]!.replace(/'/g, "'\\''")}'`);
    if (i < partPaths.length - 1) {
      lines.push(`file '${silencePath.replace(/'/g, "'\\''")}'`);
    }
  }
  const { writeFile } = await import("node:fs/promises");
  await writeFile(listPath, `${lines.join("\n")}\n`);

  try {
    await execFileAsync(
      FFMPEG,
      [
        "-nostdin",
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        listPath,
        "-codec:a",
        "libmp3lame",
        "-q:a",
        "4",
        outPath,
      ],
      { timeout: 120_000 },
    );
  } finally {
    await unlink(listPath).catch(() => {});
    await unlink(silencePath).catch(() => {});
    for (const p of partPaths) {
      await unlink(p).catch(() => {});
    }
  }
}

export async function synthesizeMacosSystemSpeechMp3(
  text: string,
  opts: { voice: string; rate?: number; outPath: string; maxInputChars?: number },
): Promise<void> {
  if (!isMacosSystemTtsAvailable()) {
    throw new Error("macOS system TTS unavailable");
  }
  const spoken = text.trim().slice(0, opts.maxInputChars ?? 1000);
  if (!spoken) throw new Error("empty_text");

  const rate = opts.rate ?? MACOS_SAY_BASE_RATE;
  const sentences = splitSpokenSentences(spoken);

  if (sentences.length <= 1) {
    await sayToMp3(spoken, { voice: opts.voice, rate, outPath: opts.outPath });
    return;
  }

  const workDir = await mkdtemp(path.join(tmpdir(), "ken-say-"));
  const partPaths: string[] = [];
  try {
    for (let i = 0; i < sentences.length; i++) {
      const partPath = path.join(workDir, `part-${String(i).padStart(3, "0")}.mp3`);
      await sayToMp3(sentences[i]!, {
        voice: opts.voice,
        rate,
        outPath: partPath,
      });
      partPaths.push(partPath);
    }
    await concatMp3WithPauses(partPaths, opts.outPath, SENTENCE_PAUSE_SEC);
  } finally {
    for (const p of partPaths) {
      await unlink(p).catch(() => {});
    }
    const { rmdir } = await import("node:fs/promises");
    await rmdir(workDir).catch(() => {});
  }
}
