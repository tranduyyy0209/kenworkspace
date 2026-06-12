import { execFile } from "node:child_process";
import { promisify } from "node:util";
import ffmpegInstaller from "@ffmpeg-installer/ffmpeg";

const execFileAsync = promisify(execFile);

/** Accurate MP3 duration via ffmpeg (generate script only). */
export async function getAudioDurationSecFromFile(
    filePath: string,
): Promise<number | null> {
    try {
        const { stderr } = await execFileAsync(
            ffmpegInstaller.path,
            ["-i", filePath, "-f", "null", "-"],
            { maxBuffer: 4 * 1024 * 1024 },
        );
        return parseFfmpegDuration(stderr);
    } catch (err) {
        const stderr =
            err && typeof err === "object" && "stderr" in err
                ? String((err as { stderr: string }).stderr)
                : "";
        return parseFfmpegDuration(stderr);
    }
}

function parseFfmpegDuration(stderr: string): number | null {
    const m = stderr.match(/Duration: (\d{2}):(\d{2}):(\d{2}\.\d{2})/);
    if (!m) return null;
    return (
        Number(m[1]) * 3600 + Number(m[2]) * 60 + Number.parseFloat(m[3])
    );
}
