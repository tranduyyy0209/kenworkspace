export type VirtualAudioPlatform = "darwin" | "win32" | "unsupported";

export type VirtualAudioStatus = {
  platform: VirtualAudioPlatform;
  enabled: boolean;
  voiceEnabled: boolean;
  ready: boolean;
  virtualMicPlaybackDevice: string | null;
  dolphinMicHint: string | null;
  setupCommand: string | null;
  reason: string | null;
};

export type VirtualMicRouteResult =
  | { ok: true; monitorOutput: string | null }
  | { ok: false; error: string };
