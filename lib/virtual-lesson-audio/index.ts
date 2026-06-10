import {
  enableBlackholeMicRouteOnly,
  getMonitorOutputDevice as getMacMonitorOutputDevice,
  isBlackholeFeedRunning,
  isBlackholeLessonAudioEnabled,
  killAllVoicePumpProcesses,
  pumpMp3ToBlackhole,
  restoreMacAudioAfterLesson,
  resolveBlackholeDevice,
  turnOffBlackholeLessonAudio,
  turnOnBlackholeLessonAudio,
} from "@/lib/blackhole-feed-server";
import type {
  VirtualAudioPlatform,
  VirtualAudioStatus,
  VirtualMicRouteResult,
} from "@/lib/virtual-lesson-audio/types";
import {
  enableWindowsVirtualMicRouteOnly,
  getWindowsMonitorOutputDevice,
  getWindowsVirtualAudioReadiness,
  isWindowsVirtualFeedRunning,
  isWindowsVirtualLessonAudioEnabled,
  killAllWindowsVoicePumpProcesses,
  pumpMp3ToWindowsVirtualMic,
  restoreWindowsAudioAfterLesson,
  resolveWindowsVirtualPlaybackDevice,
  turnOffWindowsVirtualLessonAudio,
  turnOnWindowsVirtualLessonAudio,
} from "@/lib/virtual-lesson-audio/win32";

export function getVirtualAudioPlatform(): VirtualAudioPlatform {
  if (process.platform === "darwin") return "darwin";
  if (process.platform === "win32") return "win32";
  return "unsupported";
}

/** macOS default on; Windows opt-in via VB-Cable (see .env.example). */
export function isVirtualLessonAudioEnabled(): boolean {
  if (process.platform === "darwin") return isBlackholeLessonAudioEnabled();
  if (process.platform === "win32") return isWindowsVirtualLessonAudioEnabled();
  return false;
}

export function isVirtualFeedRunning(): boolean {
  if (process.platform === "darwin") return isBlackholeFeedRunning();
  if (process.platform === "win32") return isWindowsVirtualFeedRunning();
  return false;
}

export async function getVirtualAudioStatus(
  voiceEnabled: boolean,
): Promise<VirtualAudioStatus> {
  const platform = getVirtualAudioPlatform();
  if (platform === "darwin") {
    const enabled = isBlackholeLessonAudioEnabled();
    let virtualMicPlaybackDevice: string | null = null;
    let ready = false;
    let reason: string | null = null;
    if (enabled) {
      try {
        virtualMicPlaybackDevice = await resolveBlackholeDevice();
        ready = Boolean(virtualMicPlaybackDevice);
      } catch (e) {
        reason = e instanceof Error ? e.message : "BlackHole not found";
      }
    } else {
      reason = "not macOS or BLACKHOLE_LESSON_AUDIO=off";
    }
    return {
      platform,
      enabled,
      voiceEnabled,
      ready,
      virtualMicPlaybackDevice,
      dolphinMicHint: virtualMicPlaybackDevice,
      setupCommand: "npm run lesson-audio:setup",
      reason,
    };
  }

  if (platform === "win32") {
    const enabled = isWindowsVirtualLessonAudioEnabled();
    const readiness = enabled
      ? await getWindowsVirtualAudioReadiness()
      : {
          ready: false,
          playbackDevice: null,
          dolphinMicHint: "CABLE Output (VB-Audio Virtual Cable)",
          reason: "Windows virtual audio disabled — set LESSON_VIRTUAL_AUDIO=1",
        };
    return {
      platform,
      enabled,
      voiceEnabled,
      ready: readiness.ready,
      virtualMicPlaybackDevice: readiness.playbackDevice,
      dolphinMicHint: readiness.dolphinMicHint,
      setupCommand: "npm run lesson-audio:setup",
      reason: readiness.reason,
    };
  }

  return {
    platform,
    enabled: false,
    voiceEnabled: false,
    ready: false,
    virtualMicPlaybackDevice: null,
    dolphinMicHint: null,
    setupCommand: null,
    reason: "Unsupported OS for virtual lesson mic",
  };
}

export async function enableVirtualMicRouteOnly(): Promise<VirtualMicRouteResult> {
  if (process.platform === "darwin") return enableBlackholeMicRouteOnly();
  if (process.platform === "win32") return enableWindowsVirtualMicRouteOnly();
  return { ok: false, error: "Virtual lesson audio unsupported on this OS" };
}

export function pumpMp3ToVirtualMic(
  filePath: string,
  opts?: { monitorDevice?: string | null; volume?: string },
): Promise<void> {
  if (process.platform === "darwin") return pumpMp3ToBlackhole(filePath, opts);
  if (process.platform === "win32") return pumpMp3ToWindowsVirtualMic(filePath, opts);
  return Promise.reject(new Error("Virtual lesson audio unsupported on this OS"));
}

export async function getMonitorOutputDevice(): Promise<string | null> {
  if (process.platform === "darwin") return getMacMonitorOutputDevice();
  if (process.platform === "win32") return getWindowsMonitorOutputDevice();
  return null;
}

export async function killAllVirtualVoicePumpProcesses(): Promise<void> {
  if (process.platform === "darwin") return killAllVoicePumpProcesses();
  if (process.platform === "win32") return killAllWindowsVoicePumpProcesses();
}

export async function turnOnVirtualLessonAudio(): Promise<
  { ok: true; pid: number } | { ok: false; error: string }
> {
  if (process.platform === "darwin") return turnOnBlackholeLessonAudio();
  if (process.platform === "win32") return turnOnWindowsVirtualLessonAudio();
  return { ok: false, error: "Virtual lesson audio unsupported on this OS" };
}

export async function turnOffVirtualLessonAudio(): Promise<void> {
  if (process.platform === "darwin") return turnOffBlackholeLessonAudio();
  if (process.platform === "win32") return turnOffWindowsVirtualLessonAudio();
}

export async function restoreVirtualAudioAfterLesson(): Promise<{
  output: string | null;
  input: string | null;
}> {
  if (process.platform === "darwin") return restoreMacAudioAfterLesson();
  if (process.platform === "win32") return restoreWindowsAudioAfterLesson();
  return { output: null, input: null };
}

export async function resolveVirtualPlaybackDevice(): Promise<string | null> {
  if (process.platform === "darwin") {
    try {
      return await resolveBlackholeDevice();
    } catch {
      return null;
    }
  }
  if (process.platform === "win32") return resolveWindowsVirtualPlaybackDevice();
  return null;
}

/** @deprecated Use {@link isVirtualLessonAudioEnabled}. */
export { isBlackholeLessonAudioEnabled } from "@/lib/blackhole-feed-server";
