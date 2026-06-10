import { execFile, spawn, type ChildProcess } from "node:child_process";
import { existsSync, unlinkSync } from "node:fs";
import { promisify } from "node:util";
import path from "node:path";
import type { VirtualMicRouteResult } from "@/lib/virtual-lesson-audio/types";

const execFileAsync = promisify(execFile);

const FFMPEG = "ffmpeg";
const DEFAULT_PLAYBACK =
  process.env.VIRTUAL_MIC_PLAYBACK_DEVICE?.trim() ||
  process.env.WINDOWS_VB_CABLE_INPUT?.trim() ||
  "CABLE Input";
const DEFAULT_TTS_VOLUME =
  process.env.BLACKHOLE_TTS_VOLUME?.trim() || "10.0";
const PID_FILE = path.join(process.env.TEMP || "C:\\Temp", "vb-cable_ffmpeg.pid");

let resolvedPlaybackDevice: string | null = null;
let resolvedMonitorDevice: string | null = null;
const activePumpProcs = new Set<ChildProcess>();

function ttsAudioFilter(volume: string): string {
  return `volume=${volume},alimiter=limit=0.98,loudnorm=I=-14:TP=-1:LRA=9`;
}

export function isWindowsVirtualAudioFlagEnabled(): boolean {
  const flag = process.env.LESSON_VIRTUAL_AUDIO?.trim().toLowerCase();
  if (flag === "1" || flag === "true" || flag === "on") return true;
  if (flag === "0" || flag === "false" || flag === "off") return false;
  const winFlag = process.env.WINDOWS_LESSON_VIRTUAL_AUDIO?.trim().toLowerCase();
  if (winFlag === "1" || winFlag === "true" || winFlag === "on") return true;
  if (winFlag === "0" || winFlag === "false" || winFlag === "off") return false;
  return true;
}

export function isWindowsVirtualLessonAudioEnabled(): boolean {
  if (process.platform !== "win32") return false;
  if (!isWindowsVirtualAudioFlagEnabled()) return false;
  const flag = process.env.BLACKHOLE_LESSON_AUDIO?.trim().toLowerCase();
  if (flag === "0" || flag === "false" || flag === "off") return false;
  return true;
}

async function listWasapiDevices(): Promise<{
  outputs: string[];
  inputs: string[];
}> {
  try {
    const { stderr } = await execFileAsync(
      FFMPEG,
      ["-hide_banner", "-list_devices", "true", "-f", "wasapi", "-i", "dummy"],
      { timeout: 15_000, windowsHide: true },
    );
    const text = String(stderr ?? "");
    const outputs: string[] = [];
    const inputs: string[] = [];
    let section: "none" | "out" | "in" = "none";
    for (const line of text.split(/\r?\n/)) {
      if (/WASAPI output devices/i.test(line)) {
        section = "out";
        continue;
      }
      if (/WASAPI input devices/i.test(line)) {
        section = "in";
        continue;
      }
      const m = line.match(/^\s*\d+\]\s+"(.+)"\s*$/);
      if (!m?.[1]) continue;
      if (section === "out") outputs.push(m[1]);
      if (section === "in") inputs.push(m[1]);
    }
    return { outputs, inputs };
  } catch (e) {
    const err = e as { stderr?: string; stdout?: string };
    const text = `${err.stderr ?? ""}\n${err.stdout ?? ""}`;
    const outputs: string[] = [];
    const inputs: string[] = [];
    let section: "none" | "out" | "in" = "none";
    for (const line of text.split(/\r?\n/)) {
      if (/WASAPI output devices/i.test(line)) {
        section = "out";
        continue;
      }
      if (/WASAPI input devices/i.test(line)) {
        section = "in";
        continue;
      }
      const m = line.match(/^\s*\d+\]\s+"(.+)"\s*$/);
      if (!m?.[1]) continue;
      if (section === "out") outputs.push(m[1]);
      if (section === "in") inputs.push(m[1]);
    }
    return { outputs, inputs };
  }
}

function pickDevice(
  devices: string[],
  preferred: string,
  pattern: RegExp,
): string | null {
  const exact = devices.find((d) => d === preferred);
  if (exact) return exact;
  const fuzzy = devices.find((d) => pattern.test(d));
  return fuzzy ?? null;
}

export async function resolveWindowsVirtualPlaybackDevice(): Promise<string | null> {
  if (resolvedPlaybackDevice) return resolvedPlaybackDevice;
  const { outputs } = await listWasapiDevices();
  const hit = pickDevice(outputs, DEFAULT_PLAYBACK, /cable input/i);
  resolvedPlaybackDevice = hit;
  return hit;
}

export async function resolveWindowsMonitorDevice(): Promise<string | null> {
  if (resolvedMonitorDevice) return resolvedMonitorDevice;
  const { outputs } = await listWasapiDevices();
  const hit =
    outputs.find((d) => !/cable input/i.test(d) && /speakers|realtek|headphone|output/i.test(d)) ??
    outputs.find((d) => !/cable input/i.test(d)) ??
    null;
  resolvedMonitorDevice = hit;
  return hit;
}

export async function getWindowsVirtualAudioReadiness(): Promise<{
  ready: boolean;
  playbackDevice: string | null;
  dolphinMicHint: string | null;
  reason: string | null;
}> {
  if (!isWindowsVirtualLessonAudioEnabled()) {
    return {
      ready: false,
      playbackDevice: null,
      dolphinMicHint: null,
      reason: "WINDOWS_LESSON_VIRTUAL_AUDIO off or BLACKHOLE_LESSON_AUDIO=off",
    };
  }
  try {
    await execFileAsync(FFMPEG, ["-version"], {
      timeout: 5_000,
      windowsHide: true,
    });
  } catch {
    return {
      ready: false,
      playbackDevice: null,
      dolphinMicHint: "CABLE Output (VB-Audio Virtual Cable)",
      reason: "ffmpeg not found — install ffmpeg and add to PATH",
    };
  }

  const playback = await resolveWindowsVirtualPlaybackDevice();
  const { inputs } = await listWasapiDevices();
  const cableMic = pickDevice(
    inputs,
    "CABLE Output (VB-Audio Virtual Cable)",
    /cable output/i,
  );

  if (!playback) {
    return {
      ready: false,
      playbackDevice: null,
      dolphinMicHint: cableMic ?? "CABLE Output (VB-Audio Virtual Cable)",
      reason:
        "VB-Audio Virtual Cable not found — run npm run lesson-audio:setup (install CABLE, reboot if needed)",
    };
  }

  return {
    ready: true,
    playbackDevice: playback,
    dolphinMicHint: cableMic ?? "CABLE Output (VB-Audio Virtual Cable)",
    reason: null,
  };
}

export async function enableWindowsVirtualMicRouteOnly(): Promise<VirtualMicRouteResult> {
  if (!isWindowsVirtualLessonAudioEnabled()) {
    return { ok: false, error: "Windows virtual lesson audio disabled" };
  }
  const readiness = await getWindowsVirtualAudioReadiness();
  if (!readiness.ready || !readiness.playbackDevice) {
    return {
      ok: false,
      error: readiness.reason ?? "VB-Cable not ready",
    };
  }
  const monitor = await resolveWindowsMonitorDevice();
  return { ok: true, monitorOutput: monitor };
}

function pumpMp3ToWasapiDevice(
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
        ttsAudioFilter(volume),
        "-ac",
        "2",
        "-f",
        "wasapi",
        device,
      ],
      { stdio: "ignore", windowsHide: true },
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

export function pumpMp3ToWindowsVirtualMic(
  filePath: string,
  opts?: { monitorDevice?: string | null; volume?: string },
): Promise<void> {
  return (async () => {
    const playback = await resolveWindowsVirtualPlaybackDevice();
    if (!playback) {
      throw new Error("VB-Cable playback device (CABLE Input) not found");
    }
    const vol = opts?.volume ?? DEFAULT_TTS_VOLUME;
    const targets = [playback];
    const monitor = opts?.monitorDevice;
    if (monitor && monitor !== playback) targets.push(monitor);
    await Promise.all(
      targets.map((device) => pumpMp3ToWasapiDevice(filePath, device, vol)),
    );
  })();
}

export async function killAllWindowsVoicePumpProcesses(): Promise<void> {
  for (const proc of [...activePumpProcs]) {
    try {
      proc.kill("SIGTERM");
    } catch {
      /* */
    }
  }
  activePumpProcs.clear();
  if (existsSync(PID_FILE)) {
    try {
      unlinkSync(PID_FILE);
    } catch {
      /* */
    }
  }
}

export async function turnOffWindowsVirtualLessonAudio(): Promise<void> {
  if (!isWindowsVirtualLessonAudioEnabled()) return;
  await killAllWindowsVoicePumpProcesses();
}

export async function getWindowsMonitorOutputDevice(): Promise<string | null> {
  return resolveWindowsMonitorDevice();
}

export function isWindowsVirtualFeedRunning(): boolean {
  return activePumpProcs.size > 0;
}

export async function turnOnWindowsVirtualLessonAudio(): Promise<
  { ok: true; pid: number } | { ok: false; error: string }
> {
  const routed = await enableWindowsVirtualMicRouteOnly();
  if (!routed.ok) return routed;
  return { ok: true, pid: 0 };
}

export async function restoreWindowsAudioAfterLesson(): Promise<{
  output: string | null;
  input: string | null;
}> {
  await killAllWindowsVoicePumpProcesses();
  return { output: null, input: null };
}
