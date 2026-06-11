import { randInt, randomChance } from "@/lib/dolphin/human-random";
import type {
  DolphinAudio,
  DolphinClientRect,
  DolphinDeviceName,
  DolphinMacAddress,
  DolphinMediaDevices,
  DolphinPlatform,
  DolphinProfileCloudCompanionFields,
  DolphinProfileNotesColor,
  DolphinScreen,
} from "@/lib/dolphin/types";

/** Same blacklist Dolphin Anty uses for "protect" ports on manual profiles. */
export const DOLPHIN_PROFILE_PORTS_BLACKLIST =
  "3389,5900,5800,7070,6568,5938,63333,5901,5902,5903,5950,5931,5939,6039,5944,6040,5279,2112";

const SCREEN_RESOLUTIONS = [
  "1920x1080",
  "1366x768",
  "1440x900",
  "1536x864",
  "1280x720",
  "2560x1440",
  "1680x1050",
  "1280x800",
] as const;

const DEVICE_NAME_PREFIXES: Record<DolphinPlatform, readonly string[]> = {
  windows: ["DESKTOP", "LAPTOP", "WORKSTATION", "HOME-PC"],
  macos: ["MacBook-Pro", "MacBook-Air", "iMac", "Mac-mini"],
  linux: ["ubuntu", "fedora", "debian", "linux-desktop"],
};

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

function randomNoisePair(): [number, number] {
  return [randInt(1, 8), randInt(1, 8)];
}

function randomMacAddress(): string {
  const hex = () => randInt(0, 255).toString(16).padStart(2, "0");
  return Array.from({ length: 6 }, hex).join(":").toUpperCase();
}

function randomDeviceLabel(platform: DolphinPlatform): string {
  const prefix = pick(DEVICE_NAME_PREFIXES[platform]);
  const suffix = randInt(1000, 999_999);
  return `${prefix}-${suffix}`;
}

function randomClientRect(): DolphinClientRect {
  return randomChance(0.35, 0.55) ? { mode: "noise" } : { mode: "real" };
}

function randomScreen(): DolphinScreen {
  if (randomChance(0.4, 0.6)) {
    return { mode: "real", resolution: null };
  }
  return { mode: "manual", resolution: pick(SCREEN_RESOLUTIONS) };
}

function randomMediaDevices(): DolphinMediaDevices {
  const base = {
    audioInputs: null,
    videoInputs: null,
    audioOutputs: null,
  } as const;
  return randomChance(0.3, 0.5)
    ? { mode: "noise", ...base }
    : { mode: "real", ...base };
}

function randomAudio(): DolphinAudio {
  return randomChance(0.25, 0.45) ? { mode: "noise" } : { mode: "real" };
}

function randomMacAddressField(): DolphinMacAddress {
  if (randomChance(0.15, 0.3)) {
    return { mode: "manual", value: randomMacAddress() };
  }
  return { mode: "off", value: null };
}

function randomDeviceNameField(platform?: DolphinPlatform): DolphinDeviceName {
  if (platform && randomChance(0.12, 0.28)) {
    const label = randomDeviceLabel(platform);
    return { mode: "manual", value: label, valueNew: label };
  }
  return { mode: "off", value: null, valueNew: null };
}

/** Random note highlight color for bulk-created profiles. */
export function randomDolphinProfileNotesColor(): DolphinProfileNotesColor {
  const colors: DolphinProfileNotesColor[] = [
    "blue",
    "green",
    "purple",
    "red",
    "orange",
    "gray",
  ];
  return pick(colors);
}

/**
 * Random companion fingerprint fields for new profiles.
 * Dolphin requires these as objects (not `""`) so Cloud GET + Anty Edit work.
 */
export function randomDolphinProfileCloudCompanionFields(
  platform?: DolphinPlatform,
): DolphinProfileCloudCompanionFields {
  return {
    clientRect: randomClientRect(),
    screen: randomScreen(),
    ports: { mode: "protect", blacklist: DOLPHIN_PROFILE_PORTS_BLACKLIST },
    mediaDevices: randomMediaDevices(),
    audio: randomAudio(),
    fontsMode: randomChance(0.2, 0.4) ? "manual" : "auto",
    macAddress: randomMacAddressField(),
    deviceName: randomDeviceNameField(platform),
    args: [],
  };
}

/**
 * Stable companion defaults for repairing Cloud 500 records — not randomized.
 */
export function dolphinProfileCloudRepairFields(): DolphinProfileCloudCompanionFields {
  return {
    clientRect: { mode: "real" },
    screen: { mode: "real", resolution: null },
    ports: { mode: "protect", blacklist: DOLPHIN_PROFILE_PORTS_BLACKLIST },
    mediaDevices: {
      mode: "real",
      audioInputs: null,
      videoInputs: null,
      audioOutputs: null,
    },
    audio: { mode: "real" },
    fontsMode: "auto",
    macAddress: { mode: "off", value: null },
    deviceName: { mode: "off", value: null, valueNew: null },
    args: [],
  };
}

/** @deprecated Use randomDolphinProfileCloudCompanionFields — kept for imports. */
export function dolphinProfileCloudCompanionFields(
  platform?: DolphinPlatform,
): DolphinProfileCloudCompanionFields {
  return randomDolphinProfileCloudCompanionFields(platform);
}
