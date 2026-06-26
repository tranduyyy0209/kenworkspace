import {
  ScreenSharePresets,
  VideoPresets,
  type RoomConnectOptions,
  type RoomOptions,
  type ScreenShareCaptureOptions,
  type VideoCodec,
} from "livekit-client";

/** `high` = native resolution + higher bitrate (heavy). Default `balanced` for smoother share. */
export type MeetsScreenShareQuality = "balanced" | "high";

export function meetsScreenShareQuality(): MeetsScreenShareQuality {
  const raw =
    typeof process !== "undefined"
      ? process.env.NEXT_PUBLIC_MEETS_SCREEN_SHARE_QUALITY?.trim().toLowerCase()
      : "";
  if (raw === "high" || raw === "original" || raw === "4k") return "high";
  return "balanced";
}

// --- Camera -----------------------------------------------------------------

export const MEETS_CAMERA_CAPTURE = {
  resolution: VideoPresets.h720.resolution,
} as const;

export const MEETS_CAMERA_MAX_BITRATE = 3_000_000;

// --- Screen share capture ----------------------------------------------------

const MEETS_SCREEN_SHARE_BALANCED = {
  capture: {
    resolution: ScreenSharePresets.h1080fps15.resolution,
    contentHint: "motion" as const,
    audio: true,
    systemAudio: "include" as const,
    suppressLocalAudioPlayback: true,
  } satisfies ScreenShareCaptureOptions,
  encoding: {
    maxBitrate: 2_500_000,
    maxFramerate: 15,
  },
};

const MEETS_SCREEN_SHARE_HIGH = {
  capture: {
    resolution: ScreenSharePresets.original.resolution,
    contentHint: "detail" as const,
    audio: true,
    systemAudio: "include" as const,
    suppressLocalAudioPlayback: true,
  } satisfies ScreenShareCaptureOptions,
  encoding: {
    maxBitrate: 8_000_000,
    maxFramerate: 15,
  },
};

function screenShareTier() {
  return meetsScreenShareQuality() === "high"
    ? MEETS_SCREEN_SHARE_HIGH
    : MEETS_SCREEN_SHARE_BALANCED;
}

/** LiveKit `setScreenShareEnabled(..., opts)` — capped at 1080p by default (not native 4K/Retina). */
export const MEETS_SCREEN_SHARE_CAPTURE: ScreenShareCaptureOptions =
  screenShareTier().capture;

const MEETS_SCREEN_SHARE_ENCODING = screenShareTier().encoding;

/** Watch party: data-channel sync only (no camera). Keep options light to reduce join load. */
export const WATCH_LIVEKIT_ROOM_OPTIONS = {
  adaptiveStream: false,
  dynacast: false,
} satisfies RoomOptions;

/** Fewer websocket retries — avoids hammering every LiveKit region on 429/rate limits. */
export const WATCH_LIVEKIT_CONNECT_OPTIONS = {
  maxRetries: 1,
  peerConnectionTimeout: 15_000,
  websocketTimeout: 12_000,
} satisfies RoomConnectOptions;

// VP8 simulcast: broader browser compat (works on Safari), lower CPU vs VP9 SVC.
// VP9 + SVC was causing join failures and codec negotiation stalls on some clients.
const MEETS_VIDEO_CODEC: VideoCodec = "vp8";

export const MEETS_LIVEKIT_ROOM_OPTIONS = {
  adaptiveStream: true,
  dynacast: true,

  videoCaptureDefaults: {
    resolution: MEETS_CAMERA_CAPTURE.resolution,
  },

  publishDefaults: {
    simulcast: true,
    videoCodec: MEETS_VIDEO_CODEC,
    backupCodec: false,

    videoEncoding: {
      ...VideoPresets.h720.encoding,
      maxBitrate: MEETS_CAMERA_MAX_BITRATE,
    },

    screenShareEncoding: {
      ...MEETS_SCREEN_SHARE_ENCODING,
    },

    degradationPreference: "maintain-framerate",
  },
} satisfies RoomOptions;

export const MEETS_LIVEKIT_CONNECT_OPTIONS = {
  maxRetries: 1,
  peerConnectionTimeout: 15_000,
  websocketTimeout: 12_000,
} satisfies RoomConnectOptions;
