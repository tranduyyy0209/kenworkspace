import { execFile, spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync, unlinkSync } from "node:fs";
import { promisify } from "node:util";
import { writeFile } from "node:fs/promises";

const execFileAsync = promisify(execFile);

const DEFAULT_BLACKHOLE = "BlackHole 2ch";
/** Pink noise level when pumping into BlackHole (meet / test mic). */
const PINK_NOISE_AMPLITUDE =
  process.env.BLACKHOLE_NOISE_AMPLITUDE?.trim() || "0.35";
/** TTS mp3 boost when pumping into BlackHole input. */
const DEFAULT_TTS_VOLUME =
  process.env.BLACKHOLE_TTS_VOLUME?.trim() || "10.0";
const PID_FILE = "/tmp/blackhole_ffmpeg.pid";
const RESTORE_FILE = "/tmp/blackhole_audio_restore.json";
const FFMPEG = "ffmpeg";
const SWITCH_AUDIO = "SwitchAudioSource";

type AudioSnapshot = { output: string; input: string };

let feedProc: ChildProcess | null = null;
let memSnapshot: AudioSnapshot | null = null;
let resolvedBlackholeDevice: string | null = null;
const activePumpProcs = new Set<ChildProcess>();

function ttsAudioFilter(volume: string): string {
  return `volume=${volume},alimiter=limit=0.98`;
}

function ttsAudioFilterFallback(volume: string): string {
  return `volume=${volume}`;
}

let lastPumpError: string | null = null;
let lastPumpSuccessAt: number | null = null;
let pumpSuccessCount = 0;

export function getBlackholePumpStatus(): {
  lastError: string | null;
  lastSuccessAt: number | null;
  successCount: number;
} {
  return {
    lastError: lastPumpError,
    lastSuccessAt: lastPumpSuccessAt,
    successCount: pumpSuccessCount,
  };
}

/** Kill any ffmpeg pink/brown noise (never used during lesson voice). */
async function killAllNoiseFfmpeg(): Promise<void> {
  for (const pattern of ["anoisesrc=color=pink", "anoisesrc=color=brown"]) {
    try {
      await execFileAsync("pkill", ["-f", pattern], { timeout: 5_000 });
    } catch {
      /* none matched */
    }
  }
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

async function audioDeviceExists(
  input: boolean,
  name: string,
): Promise<boolean> {
  const devices = await listAudioDevices(input);
  return devices.includes(name);
}

async function switchAudioToDevice(
  input: boolean,
  device: string,
): Promise<boolean> {
  if (!(await audioDeviceExists(input, device))) return false;
  const args = input
    ? ["-t", "input", "-s", device]
    : ["-s", device];
  return (await switchAudio(args)) != null;
}

export async function resolveBlackholeDevice(force = false): Promise<string> {
  if (!force && resolvedBlackholeDevice) return resolvedBlackholeDevice;
  const outputs = await listAudioDevices(false);
  const inputs = await listAudioDevices(true);
  const pool = [...new Set([...outputs, ...inputs])];
  const hit =
    pool.find((d) => d === DEFAULT_BLACKHOLE) ??
    pool.find((d) => /blackhole/i.test(d));
  resolvedBlackholeDevice = hit ?? DEFAULT_BLACKHOLE;
  return resolvedBlackholeDevice;
}

export function resetBlackholeDeviceCache(): void {
  resolvedBlackholeDevice = null;
}

/** On by default — BlackHole mic + real speakers. Set BLACKHOLE_MIRROR_SPEAKERS=0 to disable. */
export function isSpeakerMirrorEnabled(): boolean {
  const flag = process.env.BLACKHOLE_MIRROR_SPEAKERS?.trim().toLowerCase();
  if (flag === "0" || flag === "false" || flag === "off") return false;
  return true;
}

/** Real speakers (DELL etc.) — only when BLACKHOLE_MIRROR_SPEAKERS=1. */
export async function getSpeakerMirrorDevice(): Promise<string | null> {
  if (!isSpeakerMirrorEnabled()) return null;
  return getMonitorOutputDevice();
}

async function assertBlackholeMicRoute(): Promise<void> {
  const device = await resolveBlackholeDevice();
  const currentIn = await switchAudio(["-t", "input", "-c"]);
  if (!currentIn || !isBlackholeName(currentIn)) {
    await switchMicToBlackhole();
    console.log(`[blackhole-audio] mic → ${device}`);
  }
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
  if (!(await switchAudioToDevice(true, device))) {
    console.warn(
      "[blackhole-audio] BlackHole input not found — run npm run blackhole:setup",
    );
  }
}

async function switchMicToRestore(): Promise<void> {
  const snap = memSnapshot ?? (await readSnapshotFromDisk());
  if (snap?.input && !isBlackholeName(snap.input)) {
    if (await switchAudioToDevice(true, snap.input)) return;
  }
  const inp = await pickRealAudioDevice(true);
  if (inp) await switchAudioToDevice(true, inp);
}

async function switchAudioToRestore(): Promise<void> {
  const snap = memSnapshot ?? (await readSnapshotFromDisk());
  let out =
    snap?.output && !isBlackholeName(snap.output) ? snap.output : null;
  let inp = snap?.input && !isBlackholeName(snap.input) ? snap.input : null;
  if (out && !(await audioDeviceExists(false, out))) out = null;
  if (inp && !(await audioDeviceExists(true, inp))) inp = null;
  if (!out) out = await pickRealAudioDevice(false);
  if (!inp) inp = await pickRealAudioDevice(true);
  if (out) await switchAudioToDevice(false, out);
  if (inp) await switchAudioToDevice(true, inp);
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
  await killAllNoiseFfmpeg();
  if (feedProc) {
    try {
      feedProc.kill("SIGTERM");
    } catch {
      /* */
    }
    feedProc = null;
  }
}

function spawnPinkNoiseToBlackhole(device: string): ChildProcess {
  const proc = spawn(
    FFMPEG,
    [
      "-nostdin",
      "-hide_banner",
      "-loglevel",
      "warning",
      "-re",
      "-f",
      "lavfi",
      "-i",
      `anoisesrc=color=pink:amplitude=${PINK_NOISE_AMPLITUDE}:sample_rate=48000`,
      "-ac",
      "2",
      "-f",
      "audiotoolbox",
      device,
    ],
    { stdio: "ignore", env: process.env },
  );
  proc.on("exit", () => {
    if (feedProc === proc) feedProc = null;
    try {
      if (existsSync(PID_FILE)) unlinkSync(PID_FILE);
    } catch {
      /* */
    }
  });
  proc.on("error", (err) => {
    if (feedProc === proc) feedProc = null;
    console.error("[blackhole-audio] pink noise:", err.message);
  });
  return proc;
}

/** Route mic → BlackHole and loop pink noise into the virtual mic (meet / test). */
export async function startPinkNoiseFeed(): Promise<
  { ok: true; pid: number; device: string } | { ok: false; error: string }
> {
  if (!isBlackholeLessonAudioEnabled()) {
    return { ok: false, error: "BlackHole lesson audio disabled or not macOS" };
  }
  if (isBlackholeFeedRunning() && feedProc) {
    const device = await resolveBlackholeDevice();
    return { ok: true, pid: feedProc.pid ?? 0, device };
  }

  await killTrackedFfmpeg();
  resetBlackholeDeviceCache();

  const routed = await enableBlackholeMicRouteOnly();
  if (!routed.ok) return routed;

  const device = await resolveBlackholeDevice();
  try {
    feedProc = spawnPinkNoiseToBlackhole(device);
    const pid = feedProc.pid;
    if (!pid) {
      feedProc = null;
      return { ok: false, error: "spawn ffmpeg pink noise failed" };
    }
    await writeFile(PID_FILE, String(pid));
    console.log(
      `[blackhole-audio] pink noise → ${device} (amplitude ${PINK_NOISE_AMPLITUDE})`,
    );
    return { ok: true, pid, device };
  } catch (e) {
    feedProc = null;
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: msg };
  }
}

/** Route macOS input to BlackHole; pump target is always BlackHole (not DELL). */
export async function enableBlackholeMicRouteOnly(): Promise<
  { ok: true; monitorOutput: string } | { ok: false; error: string }
> {
  if (!isBlackholeLessonAudioEnabled()) {
    return { ok: false, error: "BlackHole lesson audio disabled or not macOS" };
  }
  await killAllNoiseFfmpeg();
  resetBlackholeDeviceCache();
  const blackhole = await resolveBlackholeDevice(true);
  await switchMicToBlackhole();
  await snapshotCurrentAudioDevices();
  await assertBlackholeMicRoute();
  console.log(
    `[blackhole-audio] lesson arm: mic + TTS pump → ${blackhole}${
      isSpeakerMirrorEnabled() ? " (+ speaker mirror on)" : ""
    }`,
  );
  return { ok: true, monitorOutput: blackhole };
}

/** Stop pink-noise ffmpeg only (keep mic routed to BlackHole). */
export async function stopPinkNoiseFeedOnly(): Promise<void> {
  await killTrackedFfmpeg();
}

/**
 * Pump an audio file into BlackHole via macOS ffmpeg.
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
  if (!existsSync(filePath)) {
    throw new Error(`audio file missing: ${filePath}`);
  }
  await assertBlackholeMicRoute();
  const blackhole = await resolveBlackholeDevice();
  const vol = opts?.volume ?? DEFAULT_TTS_VOLUME;
  const mirror =
    opts?.monitorDevice ??
    (isSpeakerMirrorEnabled() ? await getMonitorOutputDevice() : null);

  // BlackHole first — Preply mic. Serial pumps avoid audiotoolbox exit 123 races.
  await pumpMp3ToDeviceWithRetry(filePath, blackhole, vol);
  lastPumpError = null;
  lastPumpSuccessAt = Date.now();
  pumpSuccessCount += 1;

  if (mirror && mirror !== blackhole) {
    try {
      await pumpMp3ToDeviceWithRetry(filePath, mirror, vol);
    } catch (e) {
      console.warn(
        "[blackhole-audio] speaker mirror pump failed:",
        e instanceof Error ? e.message : e,
      );
    }
  }
}

async function pumpMp3ToDeviceWithRetry(
  filePath: string,
  device: string,
  volume: string,
): Promise<void> {
  const filters = [ttsAudioFilter(volume), ttsAudioFilterFallback(volume)];
  let lastErr: Error | null = null;
  for (let attempt = 0; attempt < filters.length; attempt++) {
    try {
      await pumpMp3ToDevice(filePath, device, filters[attempt]!);
      return;
    } catch (e) {
      lastErr = e instanceof Error ? e : new Error(String(e));
      if (attempt < filters.length - 1) {
        await new Promise((r) => setTimeout(r, 250));
      }
    }
  }
  lastPumpError = lastErr?.message ?? "ffmpeg pump failed";
  throw lastErr ?? new Error("ffmpeg pump failed");
}

function pumpMp3ToDevice(
  filePath: string,
  device: string,
  audioFilter: string,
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
        audioFilter,
        "-ac",
        "2",
        "-f",
        "audiotoolbox",
        device,
      ],
      { stdio: ["ignore", "ignore", "pipe"] },
    );
    let stderr = "";
    proc.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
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
      else {
        const detail = stderr.trim().slice(0, 200);
        reject(
          new Error(
            `ffmpeg pump → ${device} exit ${code ?? signal}${detail ? `: ${detail}` : ""}`,
          ),
        );
      }
    });
  });
}

/** Kill in-flight TTS ffmpeg (Cancel schedule / Stop). */
export async function killAllVoicePumpProcesses(): Promise<void> {
  await killAllNoiseFfmpeg();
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
  if (
    current &&
    !isBlackholeName(current) &&
    (await audioDeviceExists(false, current))
  ) {
    return current;
  }
  const snap = memSnapshot ?? (await readSnapshotFromDisk());
  if (
    snap?.output &&
    !isBlackholeName(snap.output) &&
    (await audioDeviceExists(false, snap.output))
  ) {
    return snap.output;
  }
  return pickRealAudioDevice(false);
}

/** turnon — snapshot devices, route mic → BlackHole (no pink noise; use npm run blackhole:feed to test). */
export async function turnOnBlackholeLessonAudio(): Promise<
  { ok: true; pid: number } | { ok: false; error: string }
> {
  if (!isBlackholeLessonAudioEnabled()) {
    return { ok: false, error: "BlackHole lesson audio disabled or not macOS" };
  }

  await killTrackedFfmpeg();

  const routed = await enableBlackholeMicRouteOnly();
  if (!routed.ok) return routed;

  return { ok: true, pid: 0 };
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

/** @deprecated Use {@link startPinkNoiseFeed}. */
export async function startBlackholeFeed(): Promise<
  { ok: true; pid: number } | { ok: false; error: string }
> {
  const result = await startPinkNoiseFeed();
  if (!result.ok) return result;
  return { ok: true, pid: result.pid };
}

/** @deprecated Use {@link turnOffBlackholeLessonAudio}. */
export async function stopBlackholeFeed(): Promise<void> {
  return turnOffBlackholeLessonAudio();
}
