import { execFile, spawn, type ChildProcess } from "node:child_process";
import { existsSync, openSync, readFileSync, unlinkSync } from "node:fs";
import { promisify } from "node:util";
import { writeFile } from "node:fs/promises";

const execFileAsync = promisify(execFile);

const DEFAULT_BLACKHOLE = "BlackHole 2ch";
/** Pink noise level — same as scripts/blackhole-feed.sh (Preply mic meter should move). */
export const BLACKHOLE_NOISE_AMPLITUDE = "0.85";
const NOISE_AMPLITUDE = BLACKHOLE_NOISE_AMPLITUDE;
/** TTS mp3 is quiet vs pink noise; boost when pumping into BlackHole input. */
const DEFAULT_TTS_VOLUME =
  process.env.BLACKHOLE_TTS_VOLUME?.trim() || "5.0";
const PID_FILE = "/tmp/blackhole_ffmpeg.pid";
const LOG_FILE = "/tmp/blackhole_ffmpeg.log";
const RESTORE_FILE = "/tmp/blackhole_audio_restore.json";
const FFMPEG = "ffmpeg";
const SWITCH_AUDIO = "SwitchAudioSource";

type AudioSnapshot = { output: string; input: string };

let feedProc: ChildProcess | null = null;
let memSnapshot: AudioSnapshot | null = null;
let resolvedBlackholeDevice: string | null = null;
const activePumpProcs = new Set<ChildProcess>();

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

export async function resolveBlackholeDevice(): Promise<string> {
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

/** Pick first real (non-BlackHole) device from list. */
async function pickRealAudioDevice(input: boolean): Promise<string | null> {
  const devices = await listAudioDevices(input);
  return devices.find((d) => !isBlackholeName(d)) ?? null;
}

/** Remember real output/input — never snapshot BlackHole (restore would stick on virtual mic). */
async function snapshotCurrentAudioDevices(): Promise<void> {
  const currentOut = await switchAudio(["-c"]);
  const currentIn = await switchAudio(["-t", "input", "-c"]);
  if (!currentOut || !currentIn) return;

  const fromDisk = await readSnapshotFromDisk();

  const output = isBlackholeName(currentOut)
    ? (fromDisk?.output && !isBlackholeName(fromDisk.output)
        ? fromDisk.output
        : await pickRealAudioDevice(false))
    : currentOut;

  const input = isBlackholeName(currentIn)
    ? (fromDisk?.input && !isBlackholeName(fromDisk.input)
        ? fromDisk.input
        : await pickRealAudioDevice(true))
    : currentIn;

  if (output && input && !isBlackholeName(output) && !isBlackholeName(input)) {
    await saveSnapshot({ output, input });
  }
}

async function switchAudioToBlackhole(): Promise<void> {
  const device = await resolveBlackholeDevice();
  await switchAudio(["-s", device]);
  await switchAudio(["-t", "input", "-s", device]);
}

/** Mic → BlackHole; speakers stay on real output so you hear the lesson in the room. */
async function switchMicToBlackhole(): Promise<void> {
  const device = await resolveBlackholeDevice();
  await switchAudio(["-t", "input", "-s", device]);
}

async function switchMicToRestore(): Promise<void> {
  const snap = memSnapshot ?? (await readSnapshotFromDisk());
  if (snap?.input && !isBlackholeName(snap.input)) {
    await switchAudio(["-t", "input", "-s", snap.input]);
    return;
  }
  const inp = await pickRealAudioDevice(true);
  if (inp) await switchAudio(["-t", "input", "-s", inp]);
}

async function switchAudioToRestore(): Promise<void> {
  const snap = memSnapshot ?? (await readSnapshotFromDisk());
  const out =
    snap?.output && !isBlackholeName(snap.output)
      ? snap.output
      : await pickRealAudioDevice(false);
  const inp =
    snap?.input && !isBlackholeName(snap.input)
      ? snap.input
      : await pickRealAudioDevice(true);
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

/** Route macOS input to BlackHole; leave speakers on the real output device. */
export async function enableBlackholeMicRouteOnly(): Promise<
  { ok: true; monitorOutput: string | null } | { ok: false; error: string }
> {
  if (!isBlackholeLessonAudioEnabled()) {
    return { ok: false, error: "BlackHole lesson audio disabled or not macOS" };
  }
  await snapshotCurrentAudioDevices();
  await switchMicToBlackhole();
  const monitorOutput = await getMonitorOutputDevice();
  return { ok: true, monitorOutput };
}

/** Stop pink-noise ffmpeg only (keep mic routed to BlackHole). */
export async function stopPinkNoiseFeedOnly(): Promise<void> {
  await killTrackedFfmpeg();
}

/**
 * Pump an audio file into BlackHole via macOS ffmpeg (same path as pink noise feed).
 * Output → BlackHole virtual input → Preply/Dolphin mic.
 */
export function pumpMp3ToBlackhole(
  filePath: string,
  opts?: { monitorDevice?: string | null; volume?: string },
): Promise<void> {
  return pumpMp3ToAudioDevices(filePath, opts);
}

async function pumpMp3ToAudioDevices(
  filePath: string,
  opts?: { monitorDevice?: string | null; volume?: string },
): Promise<void> {
  const blackhole = await resolveBlackholeDevice();
  const vol = opts?.volume ?? DEFAULT_TTS_VOLUME;
  const targets = [blackhole];
  const monitor = opts?.monitorDevice;
  if (monitor && monitor !== blackhole) targets.push(monitor);

  await Promise.all(
    targets.map((device) => pumpMp3ToDevice(filePath, device, vol)),
  );
}

function pumpMp3ToDevice(
  filePath: string,
  device: string,
  volume: string,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(
      FFMPEG,
      [
        "-nostdin",
        "-hide_banner",
        "-loglevel",
        "error",
        "-re",
        "-i",
        filePath,
        "-af",
        `volume=${volume}`,
        "-ac",
        "2",
        "-f",
        "audiotoolbox",
        device,
      ],
      { stdio: "ignore" },
    );
    activePumpProcs.add(proc);
    const finish = () => {
      activePumpProcs.delete(proc);
    };
    proc.on("error", (e) => {
      finish();
      reject(e);
    });
    proc.on("exit", (code, signal) => {
      finish();
      if (code === 0 || signal === "SIGTERM") resolve();
      else reject(new Error(`ffmpeg pump → ${device} exit ${code ?? signal}`));
    });
  });
}

/** Kill in-flight TTS ffmpeg (Cancel schedule / Stop). */
export async function killAllVoicePumpProcesses(): Promise<void> {
  for (const proc of [...activePumpProcs]) {
    try {
      proc.kill("SIGTERM");
    } catch {
      /* already dead */
    }
  }
  activePumpProcs.clear();
  try {
    await execFileAsync(
      "pkill",
      ["-f", "preply-lesson-voice/.+/seg-"],
      { timeout: 5_000 },
    );
  } catch {
    /* none matched */
  }
}

/** @deprecated Prefer {@link enableBlackholeMicRouteOnly}. */
export async function enableBlackholeRouteOnly(): Promise<
  { ok: true } | { ok: false; error: string }
> {
  const routed = await enableBlackholeMicRouteOnly();
  if (!routed.ok) return routed;
  return { ok: true };
}

/** Speaker device to mirror lesson TTS (hear tutor/student in the room). */
export async function getMonitorOutputDevice(): Promise<string | null> {
  const current = await switchAudio(["-c"]);
  if (current && !isBlackholeName(current)) return current;
  const snap = memSnapshot ?? (await readSnapshotFromDisk());
  if (snap?.output && !isBlackholeName(snap.output)) return snap.output;
  const outputs = await listAudioDevices(false);
  return outputs.find((d) => !isBlackholeName(d)) ?? null;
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

  const routed = await enableBlackholeMicRouteOnly();
  if (!routed.ok) return routed;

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

/** Stop lesson audio + restore real mic/speakers (not BlackHole). */
export async function turnOffBlackholeLessonAudio(): Promise<void> {
  if (!isBlackholeLessonAudioEnabled()) return;
  await killTrackedFfmpeg();
  await killAllVoicePumpProcesses();
  await switchAudioToRestore();
}

/** Manual restore after lesson — same as DELETE /api/local-mac-audio-on */
export async function restoreMacAudioAfterLesson(): Promise<{
  output: string | null;
  input: string | null;
}> {
  await killTrackedFfmpeg();
  await killAllVoicePumpProcesses();
  await switchAudioToRestore();
  return {
    output: await switchAudio(["-c"]),
    input: await switchAudio(["-t", "input", "-c"]),
  };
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
