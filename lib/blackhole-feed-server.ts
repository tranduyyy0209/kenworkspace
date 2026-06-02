import { execFile, spawn, type ChildProcess } from "node:child_process";
import { existsSync, openSync, readFileSync, unlinkSync } from "node:fs";
import { promisify } from "node:util";
import { writeFile } from "node:fs/promises";

const execFileAsync = promisify(execFile);

const DEFAULT_BLACKHOLE = "BlackHole 2ch";
const NOISE_AMPLITUDE = "0.85";
const PID_FILE = "/tmp/blackhole_ffmpeg.pid";
const LOG_FILE = "/tmp/blackhole_ffmpeg.log";
const RESTORE_FILE = "/tmp/blackhole_audio_restore.json";
const FFMPEG = "ffmpeg";
const SWITCH_AUDIO = "SwitchAudioSource";

type AudioSnapshot = { output: string; input: string };

let feedProc: ChildProcess | null = null;
let memSnapshot: AudioSnapshot | null = null;
let resolvedBlackholeDevice: string | null = null;

function noiseSourcePattern(): string {
  return `anoisesrc=color=pink:amplitude=${NOISE_AMPLITUDE}:sample_rate=48000`;
}

export function isBlackholeLessonAudioEnabled(): boolean {
  if (process.platform !== "darwin") return false;
  const flag = process.env.BLACKHOLE_LESSON_AUDIO?.trim().toLowerCase();
  if (flag === "0" || flag === "false" || flag === "off") return false;
  return true;
}

async function switchAudio(args: string[]): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync(SWITCH_AUDIO, args, {
      timeout: 10_000,
    });
    return stdout.trim() || null;
  } catch (e) {
    console.warn(
      "[blackhole-audio] SwitchAudioSource:",
      e instanceof Error ? e.message : e,
    );
    return null;
  }
}

async function listAudioDevices(input: boolean): Promise<string[]> {
  const args = input ? ["-t", "input", "-a"] : ["-a"];
  try {
    const { stdout } = await execFileAsync(SWITCH_AUDIO, args, {
      timeout: 10_000,
    });
    return stdout
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

async function resolveBlackholeDevice(): Promise<string> {
  if (resolvedBlackholeDevice) return resolvedBlackholeDevice;
  const outputs = await listAudioDevices(false);
  const hit =
    outputs.find((d) => /blackhole/i.test(d)) ??
    outputs.find((d) => d === DEFAULT_BLACKHOLE);
  resolvedBlackholeDevice = hit ?? DEFAULT_BLACKHOLE;
  return resolvedBlackholeDevice;
}

function isBlackholeName(name: string): boolean {
  return /blackhole/i.test(name);
}

async function readSnapshotFromDisk(): Promise<AudioSnapshot | null> {
  if (!existsSync(RESTORE_FILE)) return null;
  try {
    const raw = readFileSync(RESTORE_FILE, "utf8");
    const parsed = JSON.parse(raw) as AudioSnapshot;
    if (parsed?.output && parsed?.input) return parsed;
  } catch {
    /* */
  }
  return null;
}

async function saveSnapshot(snap: AudioSnapshot): Promise<void> {
  memSnapshot = snap;
  await writeFile(RESTORE_FILE, JSON.stringify(snap));
}

/** Remember current output/input before routing to BlackHole (any Mac, no .env). */
async function snapshotCurrentAudioDevices(): Promise<void> {
  const output = await switchAudio(["-c"]);
  const input = await switchAudio(["-t", "input", "-c"]);
  if (!output || !input) return;

  if (!isBlackholeName(output) || !isBlackholeName(input)) {
    await saveSnapshot({ output, input });
    return;
  }

  const fromDisk = await readSnapshotFromDisk();
  if (fromDisk) {
    memSnapshot = fromDisk;
    return;
  }

  const outputs = await listAudioDevices(false);
  const inputs = await listAudioDevices(true);
  const out = outputs.find((d) => !isBlackholeName(d));
  const inp = inputs.find((d) => !isBlackholeName(d));
  if (out && inp) await saveSnapshot({ output: out, input: inp });
}

async function switchAudioToBlackhole(): Promise<void> {
  const device = await resolveBlackholeDevice();
  await switchAudio(["-s", device]);
  await switchAudio(["-t", "input", "-s", device]);
}

async function switchAudioToRestore(): Promise<void> {
  const snap = memSnapshot ?? (await readSnapshotFromDisk());
  if (snap) {
    await switchAudio(["-s", snap.output]);
    await switchAudio(["-t", "input", "-s", snap.input]);
    return;
  }

  const outputs = await listAudioDevices(false);
  const inputs = await listAudioDevices(true);
  const out = outputs.find((d) => !isBlackholeName(d));
  const inp = inputs.find((d) => !isBlackholeName(d));
  if (out) await switchAudio(["-s", out]);
  if (inp) await switchAudio(["-t", "input", "-s", inp]);
}

function pidFromFileIsAlive(): boolean {
  if (!existsSync(PID_FILE)) return false;
  try {
    const pid = Number(readFileSync(PID_FILE, "utf8").trim());
    if (!Number.isFinite(pid) || pid <= 0) return false;
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function isBlackholeFeedRunning(): boolean {
  if (
    feedProc != null &&
    feedProc.exitCode == null &&
    feedProc.signalCode == null
  ) {
    return true;
  }
  return pidFromFileIsAlive();
}

async function killTrackedFfmpeg(): Promise<void> {
  if (existsSync(PID_FILE)) {
    try {
      const pid = Number(readFileSync(PID_FILE, "utf8").trim());
      if (Number.isFinite(pid) && pid > 0) {
        process.kill(pid, "SIGTERM");
      }
    } catch {
      /* already dead */
    }
    try {
      unlinkSync(PID_FILE);
    } catch {
      /* */
    }
  }
  try {
    await execFileAsync("pkill", ["-f", noiseSourcePattern()], {
      timeout: 5_000,
    });
  } catch {
    /* none matched */
  }
  if (feedProc) {
    try {
      feedProc.kill("SIGTERM");
    } catch {
      /* */
    }
    feedProc = null;
  }
}

/** turnon — snapshot devices, SwitchAudioSource → BlackHole, ffmpeg pink noise. */
export async function turnOnBlackholeLessonAudio(): Promise<
  { ok: true; pid: number } | { ok: false; error: string }
> {
  if (!isBlackholeLessonAudioEnabled()) {
    return { ok: false, error: "BlackHole lesson audio disabled or not macOS" };
  }

  if (isBlackholeFeedRunning()) {
    let pid = feedProc?.pid;
    if (!pid && existsSync(PID_FILE)) {
      pid = Number(readFileSync(PID_FILE, "utf8").trim());
    }
    if (pid && pid > 0) return { ok: true, pid };
  }

  await snapshotCurrentAudioDevices();
  await switchAudioToBlackhole();
  await killTrackedFfmpeg();

  const device = await resolveBlackholeDevice();
  const logFd = openSync(LOG_FILE, "a");

  try {
    feedProc = spawn(
      FFMPEG,
      [
        "-nostdin",
        "-hide_banner",
        "-loglevel",
        "error",
        "-re",
        "-f",
        "lavfi",
        "-i",
        noiseSourcePattern(),
        "-ac",
        "2",
        "-f",
        "audiotoolbox",
        device,
      ],
      {
        detached: true,
        stdio: ["ignore", logFd, logFd],
        env: process.env,
      },
    );
    feedProc.on("exit", () => {
      feedProc = null;
    });
    feedProc.on("error", (err) => {
      feedProc = null;
      console.error("[blackhole-audio] ffmpeg:", err.message);
    });

    const pid = feedProc.pid;
    if (!pid) {
      feedProc = null;
      return { ok: false, error: "spawn ffmpeg failed" };
    }

    await writeFile(PID_FILE, String(pid));
    feedProc.unref();
    return { ok: true, pid };
  } catch (e) {
    feedProc = null;
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: msg };
  }
}

/** turnoff — stop ffmpeg + restore devices from snapshot. */
export async function turnOffBlackholeLessonAudio(): Promise<void> {
  if (!isBlackholeLessonAudioEnabled()) return;
  await killTrackedFfmpeg();
  await switchAudioToRestore();
}

/** @deprecated Use {@link turnOnBlackholeLessonAudio}. */
export async function startBlackholeFeed(): Promise<
  { ok: true; pid: number } | { ok: false; error: string }
> {
  return turnOnBlackholeLessonAudio();
}

/** @deprecated Use {@link turnOffBlackholeLessonAudio}. */
export async function stopBlackholeFeed(): Promise<void> {
  return turnOffBlackholeLessonAudio();
}
