import { spawn, type ChildProcess } from "node:child_process";

const DEVICE = process.env.BLACKHOLE_DEVICE ?? "BlackHole 2ch";
/** Đủ to để Chrome / RMS thấy trên input BlackHole */
const NOISE_AMPLITUDE = process.env.BLACKHOLE_NOISE_AMPLITUDE ?? "0.22";

let feedProc: ChildProcess | null = null;

export function isBlackholeFeedRunning(): boolean {
  return feedProc != null && feedProc.exitCode == null && feedProc.signalCode == null;
}

export function startBlackholeFeed(): { ok: true; pid: number } | { ok: false; error: string } {
  if (isBlackholeFeedRunning()) {
    return { ok: true, pid: feedProc!.pid! };
  }

  const ffmpeg = process.env.FFMPEG_PATH ?? "ffmpeg";
  try {
    feedProc = spawn(
      ffmpeg,
      [
        "-hide_banner",
        "-loglevel",
        "warning",
        "-re",
        "-f",
        "lavfi",
        "-i",
        `anoisesrc=color=pink:amplitude=${NOISE_AMPLITUDE}:sample_rate=48000`,
        "-f",
        "audiotoolbox",
        DEVICE,
      ],
      { stdio: "ignore", env: process.env },
    );
    feedProc.on("exit", () => {
      feedProc = null;
    });
    feedProc.on("error", (err) => {
      feedProc = null;
      console.error("[blackhole-feed]", err.message);
    });
    if (!feedProc.pid) {
      feedProc = null;
      return { ok: false, error: "spawn ffmpeg failed" };
    }
    return { ok: true, pid: feedProc.pid };
  } catch (e) {
    feedProc = null;
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: msg };
  }
}

export function stopBlackholeFeed(): void {
  if (feedProc) {
    feedProc.kill("SIGTERM");
    feedProc = null;
  }
}
