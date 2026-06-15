"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useDebounce } from "use-debounce";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronUp,
  Clapperboard,
  FastForward,
  Film,
  FolderOpen,
  Info,
  LogOut,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Minus,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Rewind,
  Settings,
  Subtitles,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  LiveKitRoom,
  RoomAudioRenderer,
  StartAudio,
  useLocalParticipant,
  useRoomContext,
} from "@livekit/components-react";
import {
  ConnectionState,
  LocalAudioTrack,
  RoomEvent,
  Track,
  type RemoteParticipant,
} from "livekit-client";
import { toast } from "react-toastify";
import { WatchPartySidePanel } from "@/components/livekit/WatchPartySidePanel";
import { useWatchPartyChatAlerts } from "@/hooks/use-watch-party-chat-alerts";
import { WatchPartySubtitleOverlay } from "@/components/livekit/WatchPartyVocabOverlay";
import { MicLevelBars } from "@/components/livekit/MicLevelBars";
import { WatchSeekBar } from "@/components/livekit/WatchSeekBar";
import { WatchPlaylistMenu, type WatchPlaylistClip } from "@/components/livekit/WatchPlaylistMenu";
import { useI18n } from "@/components/i18n-provider";
import { authFetch, getAuthToken, useAuth } from "@/lib/auth-context";
import { useWatchPartyOptional } from "@/lib/watch-party-context";
import { isIeltsWatchFolder } from "@/lib/daily-ielts-watch";
import { isLikelyUnsupportedBrowserVideoUrl, isR2PublicMoviesUrl, r2KeyFromPublicUrl } from "@/lib/r2-url";
import { isWatchDriveStreamUrl, stripWatchDriveStreamAuth } from "@/lib/watch-drive-url";
import { resolveWatchPlaybackUrlClient, resolveWatchPlaybackUrlImmediate } from "@/lib/watch-drive-playback-client";
import { findActiveCueText, parseVttCues, type VttCue } from "@/lib/vtt-parse";
import {
  applyRemoteVideoState,
  encodeWatchSync,
  isAllowedSyncedMediaUrl,
  parseWatchSync,
  WATCH_SYNC_TOPIC,
  type WatchSyncEnvelope,
} from "@/lib/watch-party-protocol";
import {
  applyRemoteYoutubeState,
  applyYoutubeCaptionsPreference,
  loadYoutubeIframeApi,
  parseYouTubeVideoId,
  YT_STATE_PAUSED,
  YT_STATE_PLAYING,
  type YtPlayerApi,
} from "@/lib/youtube-watch";
import {
  resumeYoutube,
  softPauseYoutube,
} from "@/lib/youtube-soft-pause";
import {
  watchPartyMediaStorageKey,
} from "@/lib/watch-party-words-storage";
import { useMeetsLocalMicLevel } from "@/lib/use-meets-local-mic-level";
import { useWatchHlsVideo } from "@/hooks/use-watch-hls-video";
import {
    useWatchCloudPlaybackUpgrade,
    type HlsPlaybackRestore,
} from "@/hooks/use-watch-cloud-playback-upgrade";
import { useWatchPlaybackStall } from "@/hooks/use-watch-playback-stall";
import {
  playbackKindFromUrl,
  shouldTranscodeToHls,
  type WatchPlaybackKind,
} from "@/lib/watch-hls-url";
import {
  applyMp4Faststart,
  shouldApplyMp4Faststart,
} from "@/lib/watch-video-faststart";
import {
  WATCH_LIVEKIT_CONNECT_OPTIONS,
  WATCH_LIVEKIT_ROOM_OPTIONS,
} from "@/lib/meets-livekit-options";
import type { TranslationKey } from "@/lib/i18n";

type SessionProps = {
  token: string;
  serverUrl: string;
  roomDisplayName: string;
};

const START_AUDIO_BTN_CLASS =
  "rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 shadow-sm";

// Chat drawer covers full width on phones, wider on tablet (watch party
// uses this drawer up to lg breakpoint, so md sizing matters).
// Uses 100dvh so mobile browser chrome doesn't clip the bottom.
const MOBILE_CHAT_DRAWER =
  "relative z-10 flex h-[100dvh] w-full sm:w-80 md:w-96 flex-col overflow-hidden border-l border-zinc-200 bg-white shadow-[0_12px_40px_rgba(15,23,42,0.12)] animate-in slide-in-from-right duration-200 ease-out";

const WATCH_CHAT_DESKTOP =
  "hidden h-full min-h-0 w-full max-w-[min(360px,36vw)] shrink-0 flex-col overflow-hidden !rounded-lg border border-zinc-200 bg-white lg:flex";

type CloudUploadDraft = {
  url: string;
  key: string;
  suggestedTitle: string;
};

type SubtitleUploadDraft = {
    url: string;
    key: string;
    name: string;
};

function stripExt(name: string): string {
  return name.replace(/\.[a-zA-Z0-9]{1,8}$/, "");
}

function titleFromMediaUrl(url: string): string {
  try {
    const seg = decodeURIComponent(new URL(url).pathname.split("/").pop() || "");
    const base = seg.replace(/^[a-f0-9-]{8,}-/i, "");
    return stripExt(base) || stripExt(seg);
  } catch {
    return "";
  }
}

/** Shift all SRT/VTT timestamps by `delaySec` seconds (can be negative). */
function shiftSubtitleContent(content: string, delaySec: number): string {
  if (delaySec === 0) return content;
  const shiftMs = Math.round(delaySec * 1000);
  return content.replace(
    /(\d{2}:\d{2}:\d{2}[.,]\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}[.,]\d{3})/g,
    (_, s: string, e: string) => {
      const parseT = (t: string): number => {
        const [hms, ms] = t.replace(",", ".").split(".");
        const [h, m, sec] = hms.split(":").map(Number);
        return (h * 3600 + m * 60 + sec) * 1000 + Number(ms);
      };
      const fmtT = (ms: number, comma: boolean): string => {
        const t = Math.max(0, ms);
        const sep = comma ? "," : ".";
        const h = Math.floor(t / 3600000);
        const m = Math.floor((t % 3600000) / 60000);
        const sc = Math.floor((t % 60000) / 1000);
        const fr = t % 1000;
        return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sc).padStart(2, "0")}${sep}${String(fr).padStart(3, "0")}`;
      };
      const usesComma = s.includes(",");
      return `${fmtT(parseT(s) + shiftMs, usesComma)} --> ${fmtT(parseT(e) + shiftMs, usesComma)}`;
    },
  );
}

/** Convert SRT to WebVTT (adds header, changes comma→dot in timestamps). */
function srtToVtt(content: string): string {
  if (content.trimStart().startsWith("WEBVTT")) return content;
  return "WEBVTT\n\n" + content.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
}

/** Presigned PUT must use the same Content-Type as in the signature (browser often sends octet-stream for mp4/mkv). */
function inferVideoContentTypeForPresign(file: File): string {
  if (file.type && file.type.startsWith("video/")) {
    return file.type;
  }
  if (/\.mkv$/i.test(file.name)) {
    return "video/x-matroska";
  }
  return file.type || "application/octet-stream";
}

function isLivekitRateLimitError(err: unknown): boolean {
  const msg =
    err && typeof err === "object" && "message" in err
      ? String((err as { message: string }).message)
      : String(err ?? "");
  return /429|rate limit|too many requests/i.test(msg);
}

function WatchConnectionBanner({
  rateLimited,
  onManualRetry,
}: {
  rateLimited: boolean;
  onManualRetry: () => void;
}) {
  const room = useRoomContext();
  const { t } = useI18n();
  const connected = room.state === ConnectionState.Connected;
  const [phase, setPhase] = useState<"hidden" | "connecting" | "failed">("hidden");
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    if (connected) {
      setPhase("hidden");
      return;
    }
    if (rateLimited) {
      setPhase("failed");
      return;
    }
    setPhase("connecting");
    const failTimer = window.setTimeout(() => {
      setPhase((p) => (p === "connecting" ? "failed" : p));
    }, 10_000);
    return () => window.clearTimeout(failTimer);
  }, [connected, rateLimited]);

  useEffect(() => {
    const onDisconnected = () => {
      if (room.state !== ConnectionState.Connected) {
        setPhase("failed");
      }
    };
    room.on(RoomEvent.Disconnected, onDisconnected);
    return () => {
      room.off(RoomEvent.Disconnected, onDisconnected);
    };
  }, [room]);

  const retryConnect = useCallback(() => {
    setRetrying(true);
    setPhase("connecting");
    onManualRetry();
    setRetrying(false);
  }, [onManualRetry]);

  if (phase === "hidden" || phase === "connecting") {
    return null;
  }

  const isFailed = phase === "failed";
  return (
    <div
      className="mx-3 mt-2 shrink-0 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-100"
      role="status"
    >
      <p className="font-medium">
        {rateLimited
          ? t("watchLivekitRateLimitedTitle")
          : t("watchLivekitFailedTitle")}
      </p>
      <p className="mt-1 text-xs leading-relaxed opacity-90">
        {rateLimited
          ? t("watchLivekitRateLimitedHint")
          : t("watchLivekitFailedHint")}
      </p>
      <button
        type="button"
        disabled={retrying}
        onClick={() => {
          void retryConnect();
        }}
        className="mt-2 rounded-lg border border-amber-400/80 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100/80 disabled:opacity-50 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100 dark:hover:bg-amber-900/60"
      >
        {retrying ? t("watchLivekitRetrying") : t("watchLivekitRetry")}
      </button>
    </div>
  );
}

export function WatchPartySession({
  token,
  serverUrl,
  roomDisplayName,
}: SessionProps) {
  const [rateLimited, setRateLimited] = useState(false);
  const [connectKey, setConnectKey] = useState(0);

  /** LiveKit validate often returns 429 while the SDK error text stays generic. */
  useEffect(() => {
    const orig = window.fetch.bind(window);
    window.fetch = async (...args: Parameters<typeof fetch>) => {
      const res = await orig(...args);
      try {
        const url =
          typeof args[0] === "string"
            ? args[0]
            : args[0] instanceof Request
              ? args[0].url
              : "";
        if (
          res.status === 429 &&
          /livekit\.cloud/i.test(url) &&
          /\/rtc\/v1\/validate/i.test(url)
        ) {
          setRateLimited(true);
        }
      } catch {
        /* ignore */
      }
      return res;
    };
    return () => {
      window.fetch = orig;
    };
  }, []);

  const handleError = useCallback(
    (err: Error) => {
      if (isLivekitRateLimitError(err)) {
        setRateLimited(true);
      }
      console.error("watch livekit:", err);
    },
    [],
  );

  const handleManualRetry = useCallback(() => {
    setRateLimited(false);
    setConnectKey((k) => k + 1);
  }, []);

  return (
    <LiveKitRoom
      key={connectKey}
      token={token}
      serverUrl={serverUrl}
      connect
      audio={false}
      video={false}
      options={WATCH_LIVEKIT_ROOM_OPTIONS}
      connectOptions={WATCH_LIVEKIT_CONNECT_OPTIONS}
      onError={handleError}
      className="flex h-full min-h-0 w-full flex-1 flex-col text-zinc-900"
    >
      <WatchConnectionBanner
        rateLimited={rateLimited}
        onManualRetry={handleManualRetry}
      />
      <WatchPartyInner roomDisplayName={roomDisplayName} />
    </LiveKitRoom>
  );
}

const SEEK_BROADCAST_MS = 220;
const WATCH_VIDEO_FIT_KEY = "watch-video-fit";
/** HTMLMediaElement.HAVE_FUTURE_DATA — enough buffered to start playback. */
const VIDEO_HAVE_FUTURE_DATA = 3;
const WATCH_SUBTITLE_STYLE_KEY = "watch-subtitle-style";
type WatchVideoFit = "contain" | "cover";
type SubtitleSizePreset = "sm" | "md" | "lg" | "custom";

type SubtitleStylePrefs = {
  size: SubtitleSizePreset;
  customPx: number;
  bgOpacity: number;
  hoverHide: boolean;
};

const SUBTITLE_PRESET_PX: Record<Exclude<SubtitleSizePreset, "custom">, number> = {
  sm: 14,
  md: 17,
  lg: 22,
};

function readSubtitleStylePrefs(): SubtitleStylePrefs {
  const fallback: SubtitleStylePrefs = {
    size: "md",
    customPx: 18,
    bgOpacity: 78,
    hoverHide: false,
  };
  if (typeof window === "undefined") {
    return fallback;
  }
  try {
    const raw = localStorage.getItem(WATCH_SUBTITLE_STYLE_KEY);
    if (!raw) {
      return fallback;
    }
    const parsed = JSON.parse(raw) as Partial<SubtitleStylePrefs>;
    const size =
      parsed.size === "sm" || parsed.size === "md" || parsed.size === "lg" || parsed.size === "custom"
        ? parsed.size
        : fallback.size;
    const customPx =
      typeof parsed.customPx === "number" && parsed.customPx >= 10 && parsed.customPx <= 40
        ? Math.round(parsed.customPx)
        : fallback.customPx;
    const bgOpacity =
      typeof parsed.bgOpacity === "number" && parsed.bgOpacity >= 0 && parsed.bgOpacity <= 100
        ? Math.round(parsed.bgOpacity)
        : fallback.bgOpacity;
    const hoverHide = typeof parsed.hoverHide === "boolean" ? parsed.hoverHide : fallback.hoverHide;
    return { size, customPx, bgOpacity, hoverHide };
  } catch {
    return fallback;
  }
}

function readStoredVideoFit(): WatchVideoFit {
  if (typeof window === "undefined") return "cover";
  try {
    const stored = localStorage.getItem(WATCH_VIDEO_FIT_KEY);
    if (stored === "contain" || stored === "cover") return stored;
  } catch {
    /* ignore */
  }
  return "cover";
}
const WATCH_SKIP_SECONDS = 10;
const SPEED_OPTIONS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const WATCH_QUALITY_ROWS: { key: string; labelKey: TranslationKey }[] = [
  { key: "hd2160", labelKey: "watchQualityHd2160" },
  { key: "hd1440", labelKey: "watchQualityHd1440" },
  { key: "hd1080", labelKey: "watchQualityHd1080" },
  { key: "hd720", labelKey: "watchQualityHd720" },
  { key: "large", labelKey: "watchQualityLarge" },
  { key: "medium", labelKey: "watchQualityMedium" },
  { key: "small", labelKey: "watchQualitySmall" },
  { key: "tiny", labelKey: "watchQualityTiny" },
  { key: "auto", labelKey: "watchQualityAuto" },
];

function getDocumentFullscreenElement(): Element | null {
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
    mozFullScreenElement?: Element | null;
  };
  return (
    document.fullscreenElement ??
    doc.webkitFullscreenElement ??
    doc.mozFullScreenElement ??
    null
  );
}

function shortWatchRoomDisplay(name: string): string {
  if (name.length <= 24) {
    return name;
  }
  return `${name.slice(0, 10)}…${name.slice(-8)}`;
}

function formatWatchTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) {
    return "0:00";
  }
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

function WatchPartyInner({ roomDisplayName }: { roomDisplayName: string }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const router = useRouter();
  const watchParty = useWatchPartyOptional();
  const room = useRoomContext();
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const [, bumpParticipantList] = useReducer((n: number) => n + 1, 0);
  const micLevel = useMeetsLocalMicLevel(isMicrophoneEnabled);
  const [micGain, setMicGain] = useState(1);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const rawMicStreamRef = useRef<MediaStream | null>(null);
  const customMicTrackRef = useRef<LocalAudioTrack | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [desktopChatOpen, setDesktopChatOpen] = useState(true);
  const [sidePanelTab, setSidePanelTab] = useState<"chat" | "subtitles">("subtitles");
  const chatVisible = (desktopChatOpen || chatOpen) && sidePanelTab === "chat";
  const unreadChatCount = useWatchPartyChatAlerts(chatVisible);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cloudInputRef = useRef<HTMLInputElement>(null);
  const driveInputRef = useRef<HTMLInputElement>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [playbackKind, setPlaybackKind] = useState<WatchPlaybackKind | null>(null);
  const [fileBuffering, setFileBuffering] = useState(false);
  const [hlsPackaging, setHlsPackaging] = useState(false);
  const [cloudSourceMp4Url, setCloudSourceMp4Url] = useState<string | null>(null);
  const pendingHlsRestoreRef = useRef<HlsPlaybackRestore | null>(null);
  const cloudSourceMp4UrlRef = useRef<string | null>(null);
  const [fileVideoLoadState, setFileVideoLoadState] = useState<
    "idle" | "loading" | "ready" | "error"
  >("idle");
  const applyingRemote = useRef(false);
  const lastSeekBroadcast = useRef(0);
  const scrubbingRef = useRef(false);
  const pendingScrubTimeRef = useRef<number | null>(null);
  const videoTapClickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingVideoUiTimeRef = useRef(0);
  const videoUiTimeRafRef = useRef<number | null>(null);
  const lastYtUiSampleRef = useRef(0);
  const lastYtDurationSampleRef = useRef(0);
  const uploadPctDedupeRef = useRef(-1);
  const subtitlePctDedupeRef = useRef(-1);
  const videoStageRef = useRef<HTMLDivElement>(null);
  const [uiTime, setUiTime] = useState(0);
  const [scrubTime, setScrubTime] = useState(0);
  const [scrubbing, setScrubbing] = useState(false);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(1);
  const [stageFullscreen, setStageFullscreen] = useState(false);
  const [showPartnerPlayBanner, setShowPartnerPlayBanner] = useState(false);
  const partnerPlayGateRef = useRef(false);
  const ytHostRef = useRef<HTMLDivElement>(null);
  const [youtubeId, setYoutubeId] = useState<string | null>(null);
  const [youtubeUrlDraft, setYoutubeUrlDraft] = useState("");
  const [subtitleUrl, setSubtitleUrl] = useState<string>("");
  const [subtitleDelay, setSubtitleDelay] = useState(0);
  const [showSubtitleMenu, setShowSubtitleMenu] = useState(false);
  const subtitleRawRef = useRef<string | null>(null);
  const subtitleCuesRef = useRef<VttCue[]>([]);
  const [subtitleCues, setSubtitleCues] = useState<VttCue[]>([]);
  const [subtitleOverlay, setSubtitleOverlay] = useState("");
  const [subtitleStyle, setSubtitleStyle] = useState<SubtitleStylePrefs>(readSubtitleStylePrefs);
  const subtitleMenuRef = useRef<HTMLDivElement>(null);
  const settingsMenuRef = useRef<HTMLDivElement>(null);
  const standaloneSubInputRef = useRef<HTMLInputElement>(null);
  const [ytReady, setYtReady] = useState(false);
  const [fileDropActive, setFileDropActive] = useState(false);
  const ytPlayerRef = useRef<YtPlayerApi | null>(null);
  const youtubeIdRef = useRef<string | null>(null);
  const publishStateRef = useRef<() => Promise<void>>(async () => {});
  const volumeRef = useRef(1);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [quality, setQuality] = useState("default");
  const [availableQualities, setAvailableQualities] = useState<string[]>([]);
  const [ccEnabled, setCcEnabled] = useState(false);
  const ccEnabledRef = useRef(false);
  ccEnabledRef.current = ccEnabled;
  const [showSettings, setShowSettings] = useState(false);
  const [videoFit, setVideoFit] = useState<WatchVideoFit>(readStoredVideoFit);
  const [sourceBarOpen, setSourceBarOpen] = useState(true);
  const autoCollapsedSourceBarRef = useRef(false);
  type YoutubeSyncMsg = Extract<WatchSyncEnvelope, { kind: "state" }> & {
    source: "youtube";
    youtubeId: string;
  };
  const pendingYoutubeSyncRef = useRef<YoutubeSyncMsg | null>(null);
  const pendingFileSyncRef = useRef<{ currentTime: number; playing: boolean } | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  /** Set when user picks a clip from the shared playlist (IELTS folder tracking). */
  const activePlaylistFolderRef = useRef<string | null>(null);
  /** Movie title hint for OpenSubtitles search while watching. */
  const activeMediaTitleRef = useRef("");

  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState<number>(0);
  const [driveReady, setDriveReady] = useState(false);
  const [uploadViaDrive, setUploadViaDrive] = useState(false);
  const [cloudDraft, setCloudDraft] = useState<CloudUploadDraft | null>(null);
  const [subtitleDraft, setSubtitleDraft] = useState<SubtitleUploadDraft | null>(null);
  const [subtitleUploading, setSubtitleUploading] = useState(false);
  const [subtitlePct, setSubtitlePct] = useState<number>(0);
  const [subtitleSearchOpen, setSubtitleSearchOpen] = useState(false);
  const [playbackSubtitleSearchOpen, setPlaybackSubtitleSearchOpen] = useState(false);
  const [subtitleQuery, setSubtitleQuery] = useState("");
  const [subtitleSearching, setSubtitleSearching] = useState(false);
  const [subtitleResults, setSubtitleResults] = useState<
    { fileId: number; title: string; lang: string; downloads: number }[]
  >([]);

  const [debouncedSubtitleQuery] = useDebounce(subtitleQuery, 450);
  const [cloudFolder, setCloudFolder] = useState("General");
  const [cloudTitle, setCloudTitle] = useState("");
  const [cloudFolders, setCloudFolders] = useState<string[]>(["General"]);
  const [cloudSaving, setCloudSaving] = useState(false);

  useEffect(() => {
    youtubeIdRef.current = youtubeId;
  }, [youtubeId]);

  useEffect(() => {
    objectUrlRef.current = objectUrl;
  }, [objectUrl]);

  useEffect(() => {
    cloudSourceMp4UrlRef.current = cloudSourceMp4Url;
  }, [cloudSourceMp4Url]);

  const applyCloudPlaybackTarget = useCallback(
    (url: string) => {
      const target = resolveWatchPlaybackUrlImmediate(url);
      setCloudSourceMp4Url(target.mp4Url);
      setPlaybackKind(target.kind);
      setObjectUrl((prev) => {
        if (prev && prev.startsWith("blob:")) {
          URL.revokeObjectURL(prev);
        }
        return target.url;
      });
      return target;
    },
    [],
  );

  const applyPendingHlsRestore = useCallback((v: HTMLVideoElement) => {
    const pending = pendingHlsRestoreRef.current;
    if (!pending) {
      return;
    }
    pendingHlsRestoreRef.current = null;
    if (Number.isFinite(pending.time) && pending.time > 0.05) {
      try {
        v.currentTime = pending.time;
        setUiTime(pending.time);
      }
      catch {
        /* ignore */
      }
    }
    if (pending.playing) {
      void v.play().catch(() => {});
    }
  }, []);

  const upgradeToHls = useCallback(
    (hlsUrl: string, restore: HlsPlaybackRestore) => {
      if (objectUrlRef.current === hlsUrl) {
        return;
      }
      pendingHlsRestoreRef.current = restore;
      setFileBuffering(false);
      setHlsPackaging(false);
      setPlaybackKind("hls");
      setObjectUrl((prev) => {
        if (prev && prev.startsWith("blob:")) {
          URL.revokeObjectURL(prev);
        }
        return hlsUrl;
      });
      toast.success(t("watchHlsReady"), { autoClose: 5000 });
      void publishStateRef.current();
    },
    [t],
  );

  useWatchHlsVideo(videoRef, objectUrl, playbackKind);

  useWatchPlaybackStall(
    videoRef,
    playing,
    Boolean(objectUrl && !youtubeId),
    setFileBuffering,
  );

  const markVideoPlayable = useCallback((v: HTMLVideoElement) => {
    if (
      v.readyState >= VIDEO_HAVE_FUTURE_DATA
      || (Number.isFinite(v.duration) && v.duration > 0)
    ) {
      setFileVideoLoadState("ready");
    }
  }, []);

  /** Build a new subtitle blob URL from raw content + delay, revoke the previous blob. */
  const rebuildSubtitleBlob = useCallback((raw: string, delaySec: number) => {
    const shifted = shiftSubtitleContent(srtToVtt(raw), delaySec);
    const blob = new Blob([shifted], { type: "text/vtt" });
    const url = URL.createObjectURL(blob);
    setSubtitleUrl((prev) => {
      if (prev.startsWith("blob:")) URL.revokeObjectURL(prev);
      return url;
    });
  }, []);

  /** Load + parse subtitles for custom overlay (native <track> shrinks the video). */
  useEffect(() => {
    if (!subtitleUrl) {
      subtitleCuesRef.current = [];
      setSubtitleCues([]);
      setSubtitleOverlay("");
      return;
    }
    let cancelled = false;
    void (async () => {
      let raw = subtitleRawRef.current;
      if (!raw) {
        try {
          raw = await fetch(subtitleUrl).then((r) => r.text());
          if (!cancelled) {
            subtitleRawRef.current = raw;
          }
        }
        catch {
          if (!cancelled) {
            subtitleCuesRef.current = [];
            setSubtitleCues([]);
            setSubtitleOverlay("");
          }
          return;
        }
      }
      if (!raw) {
        return;
      }
      const vtt = shiftSubtitleContent(srtToVtt(raw), subtitleDelay);
      if (!cancelled) {
        const cues = parseVttCues(vtt);
        subtitleCuesRef.current = cues;
        setSubtitleCues(cues);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [subtitleUrl, subtitleDelay]);

  const syncSubtitleOverlay = useCallback((timeSec: number) => {
    if (!subtitleUrl) {
      return;
    }
    const text = findActiveCueText(subtitleCuesRef.current, timeSec);
    setSubtitleOverlay((prev) => (prev === text ? prev : text));
  }, [subtitleUrl]);

  /** Prefill OpenSubtitles search when opening the playback subtitle menu. */
  useEffect(() => {
    if (!showSubtitleMenu) {
      setPlaybackSubtitleSearchOpen(false);
      return;
    }
    setPlaybackSubtitleSearchOpen(true);
    setSubtitleQuery((q) => q || activeMediaTitleRef.current);
  }, [showSubtitleMenu]);

  /** Close subtitle menu on outside click. */
  useEffect(() => {
    if (!showSubtitleMenu) return;
    const onDown = (e: MouseEvent) => {
      if (subtitleMenuRef.current && !subtitleMenuRef.current.contains(e.target as Node)) {
        setShowSubtitleMenu(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [showSubtitleMenu]);

  /** Close playback settings on outside click or Escape (avoid flaky touch / mouseleave). */
  useEffect(() => {
    if (!showSettings) return;
    const onDown = (e: MouseEvent) => {
      if (settingsMenuRef.current && !settingsMenuRef.current.contains(e.target as Node)) {
        setShowSettings(false);
      }
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setShowSettings(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [showSettings]);

  const onStandaloneSubtitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = ev.target?.result as string;
      if (!text) return;
      subtitleRawRef.current = text;
      setSubtitleDelay(0);
      rebuildSubtitleBlob(text, 0);
    };
    reader.readAsText(file);
  };

  const removeSubtitle = useCallback(() => {
    setSubtitleUrl((prev) => {
      if (prev.startsWith("blob:")) URL.revokeObjectURL(prev);
      return "";
    });
    subtitleRawRef.current = null;
    subtitleCuesRef.current = [];
    setSubtitleCues([]);
    setSubtitleOverlay("");
    setSubtitleDelay(0);
    setShowSubtitleMenu(false);
  }, []);

  const adjustSubtitleDelay = useCallback((delta: number) => {
    setSubtitleDelay((prev) => Math.round((prev + delta) * 10) / 10);
  }, []);

  /** remoteParticipants is a mutating Map; subscribe so "n in call" updates when peers join/leave. */
  useEffect(() => {
    const onChange = () => bumpParticipantList();
    room.on(RoomEvent.ParticipantConnected, onChange);
    room.on(RoomEvent.ParticipantDisconnected, onChange);
    room.on(RoomEvent.ConnectionStateChanged, onChange);
    return () => {
      room.off(RoomEvent.ParticipantConnected, onChange);
      room.off(RoomEvent.ParticipantDisconnected, onChange);
      room.off(RoomEvent.ConnectionStateChanged, onChange);
    };
  }, [room]);

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  const scheduleVideoUiTime = useCallback((t: number) => {
    pendingVideoUiTimeRef.current = t;
    if (videoUiTimeRafRef.current != null) {
      return;
    }
    videoUiTimeRafRef.current = window.requestAnimationFrame(() => {
      videoUiTimeRafRef.current = null;
      if (!scrubbingRef.current) {
        setUiTime(pendingVideoUiTimeRef.current);
      }
    });
  }, []);

  useEffect(() => {
    return () => {
      if (videoUiTimeRafRef.current != null) {
        window.cancelAnimationFrame(videoUiTimeRafRef.current);
        videoUiTimeRafRef.current = null;
      }
    };
  }, []);

  const notifyRemotePlayBlocked = useCallback(() => {
    if (partnerPlayGateRef.current) {
      return;
    }
    partnerPlayGateRef.current = true;
    setShowPartnerPlayBanner(true);
    toast.info(t("watchPartnerPlayingTapPlay"), {
      toastId: "watch-partner-play",
      autoClose: 8000,
    });
  }, [t]);

  const clearPartnerPlayGate = useCallback(() => {
    partnerPlayGateRef.current = false;
    setShowPartnerPlayBanner(false);
  }, []);

  const publishState = useCallback(async () => {
    const lp = room.localParticipant;
    if (!lp || room.state !== ConnectionState.Connected) {
      return;
    }
    const yid = youtubeIdRef.current;
    const yp = ytPlayerRef.current;
    if (yid && yp) {
      let currentTime = 0;
      let playing = false;
      try {
        currentTime = yp.getCurrentTime();
        playing = yp.getPlayerState() === YT_STATE_PLAYING;
      } catch {
        return;
      }
      const msg: WatchSyncEnvelope = {
        v: 1,
        kind: "state",
        currentTime,
        playing,
        sentAt: Date.now(),
        source: "youtube",
        youtubeId: yid,
      };
      try {
        await lp.publishData(encodeWatchSync(msg), {
          reliable: true,
          topic: WATCH_SYNC_TOPIC,
        });
      } catch {
        /* ignore */
      }
      return;
    }
    const v = videoRef.current;
    if (!v && !objectUrlRef.current) {
      return;
    }
    const cloudSrc = objectUrlRef.current;
    const msg: WatchSyncEnvelope = {
      v: 1,
      kind: "state",
      currentTime: v?.currentTime ?? 0,
      playing: v ? !v.paused : false,
      sentAt: Date.now(),
      source: "file",
    };
    if (
      cloudSrc
      && !cloudSrc.startsWith("blob:")
      && (cloudSrc.startsWith("https:")
        || cloudSrc.startsWith("http://127.0.0.1")
        || cloudSrc.startsWith("http://localhost"))
      && isAllowedSyncedMediaUrl(cloudSrc)
    ) {
      msg.fileUrl = isWatchDriveStreamUrl(cloudSrc)
        ? stripWatchDriveStreamAuth(cloudSrc)
        : cloudSrc;
      const su = subtitleUrl.trim();
      if (su && isAllowedSyncedMediaUrl(su)) {
        msg.subtitleUrl = su;
      }
    }
    try {
      await lp.publishData(encodeWatchSync(msg), {
        reliable: true,
        topic: WATCH_SYNC_TOPIC,
      });
    } catch {
      /* ignore */
    }
  }, [room, subtitleUrl]);

  useEffect(() => {
    publishStateRef.current = publishState;
  }, [publishState]);

  const publishRequest = useCallback(async () => {
    const lp = room.localParticipant;
    if (!lp || room.state !== ConnectionState.Connected) {
      return;
    }
    const msg: WatchSyncEnvelope = { v: 1, kind: "req", sentAt: Date.now() };
    try {
      await lp.publishData(encodeWatchSync(msg), {
        reliable: true,
        topic: WATCH_SYNC_TOPIC,
      });
    } catch {
      /* ignore */
    }
  }, [room]);

  useEffect(() => {
    const onData = (
      payload: Uint8Array,
      participant?: { identity: string } | undefined,
      _kind?: unknown,
      topic?: string,
    ) => {
      /** SDK / server có thể không gửi `topic`; chỉ bỏ qua khi topic khác hẳn gói sync của mình */
      if (topic != null && topic !== "" && topic !== WATCH_SYNC_TOPIC) {
        return;
      }
      if (
        !participant ||
        participant.identity === room.localParticipant.identity
      ) {
        return;
      }
      const msg = parseWatchSync(payload);
      if (!msg) {
        return;
      }
      if (msg.kind === "req") {
        void publishState();
        return;
      }
      if (msg.source === "youtube" && msg.youtubeId) {
        if (!msg.playing) {
          partnerPlayGateRef.current = false;
          setShowPartnerPlayBanner(false);
        }
        pendingYoutubeSyncRef.current = {
          v: 1,
          kind: "state",
          source: "youtube",
          youtubeId: msg.youtubeId,
          currentTime: msg.currentTime,
          playing: msg.playing,
          sentAt: msg.sentAt,
        };
        setObjectUrl((url) => {
          if (url && url.startsWith("blob:")) {
            URL.revokeObjectURL(url);
          }
          return null;
        });
        setYoutubeId((cur) => (cur === msg.youtubeId ? cur : msg.youtubeId!));
        queueMicrotask(() => {
          const p = ytPlayerRef.current;
          if (!p || youtubeIdRef.current !== msg.youtubeId) {
            return;
          }
          applyingRemote.current = true;
          try {
            applyRemoteYoutubeState(
              p,
              msg.currentTime,
              msg.playing,
              msg.playing ? notifyRemotePlayBlocked : undefined,
            );
          } finally {
            window.requestAnimationFrame(() => {
              applyingRemote.current = false;
            });
          }
        });
        return;
      }
      if (msg.kind === "state" && msg.source !== "youtube" && msg.fileUrl) {
        const url = msg.fileUrl;
        if (!isAllowedSyncedMediaUrl(url)) {
          return;
        }
        const sub =
          msg.subtitleUrl && isAllowedSyncedMediaUrl(msg.subtitleUrl)
            ? msg.subtitleUrl
            : "";
        pendingYoutubeSyncRef.current = null;
        setYoutubeId(null);
        if (objectUrlRef.current === url) {
          setSubtitleUrl((prev) => (prev === sub ? prev : sub));
          const v = videoRef.current;
          if (!msg.playing) {
            partnerPlayGateRef.current = false;
            setShowPartnerPlayBanner(false);
          }
          if (v?.src) {
            applyingRemote.current = true;
            try {
              applyRemoteVideoState(
                v,
                msg.currentTime,
                msg.playing,
                msg.playing ? notifyRemotePlayBlocked : undefined,
              );
            } finally {
              window.requestAnimationFrame(() => {
                applyingRemote.current = false;
              });
            }
          }
          return;
        }
        pendingFileSyncRef.current = {
          currentTime: msg.currentTime,
          playing: msg.playing,
        };
        setSubtitleUrl(sub);
        applyCloudPlaybackTarget(url);
        void resolveWatchPlaybackUrlClient(url).then(
          ({ url: playbackUrl, kind }) => {
            if (objectUrlRef.current === playbackUrl) {
              return;
            }
            setPlaybackKind(kind);
            setObjectUrl((prev) => {
              if (prev && prev.startsWith("blob:")) {
                URL.revokeObjectURL(prev);
              }
              return playbackUrl;
            });
          },
        );
        return;
      }
      const v = videoRef.current;
      if (!v?.src) {
        return;
      }
      if (!msg.playing) {
        partnerPlayGateRef.current = false;
        setShowPartnerPlayBanner(false);
      }
      applyingRemote.current = true;
      try {
        applyRemoteVideoState(
          v,
          msg.currentTime,
          msg.playing,
          msg.playing ? notifyRemotePlayBlocked : undefined,
        );
      } finally {
        window.requestAnimationFrame(() => {
          applyingRemote.current = false;
        });
      }
    };

    room.on(RoomEvent.DataReceived, onData);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
    };
  }, [applyCloudPlaybackTarget, room, publishState, notifyRemotePlayBlocked]);

  useEffect(() => {
    const onParticipantConnected = (p: RemoteParticipant) => {
      const label = p.name?.trim() || p.identity || "?";
      toast.info(t("watchSomeoneJoined").replace("{name}", label), {
        toastId: `watch-join-${p.identity}`,
        autoClose: 4000,
      });
      void publishState();
    };
    const onParticipantDisconnected = (p: RemoteParticipant) => {
      const label = p.name?.trim() || p.identity || "?";
      toast.info(t("watchSomeoneLeft").replace("{name}", label), {
        toastId: `watch-leave-${p.identity}`,
        autoClose: 3000,
      });
    };
    room.on(RoomEvent.ParticipantConnected, onParticipantConnected);
    room.on(RoomEvent.ParticipantDisconnected, onParticipantDisconnected);
    return () => {
      room.off(RoomEvent.ParticipantConnected, onParticipantConnected);
      room.off(RoomEvent.ParticipantDisconnected, onParticipantDisconnected);
    };
  }, [room, publishState, t]);

  useEffect(() => {
    const askPeers = () => {
      if (room.remoteParticipants.size > 0) {
        void publishRequest();
      }
    };
    room.on(RoomEvent.Connected, askPeers);
    if (room.state === ConnectionState.Connected) {
      askPeers();
    }
    return () => {
      room.off(RoomEvent.Connected, askPeers);
    };
  }, [room, publishRequest]);

  useEffect(() => {
    return () => {
      if (objectUrl && objectUrl.startsWith("blob:")) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [objectUrl]);

  useEffect(() => {
    if (!objectUrl && !youtubeId) {
      setDuration(0);
      setUiTime(0);
      setScrubTime(0);
      setPlaying(false);
      setPlaybackKind(null);
      setFileBuffering(false);
      setCloudSourceMp4Url(null);
      setHlsPackaging(false);
    }
  }, [objectUrl, youtubeId]);

  /** YouTube IFrame API — tạo / hủy player theo videoId (mount DOM cố định, tránh React removeChild vs iframe) */
  useEffect(() => {
    if (!youtubeId) {
      setYtReady(false);
      ytPlayerRef.current = null;
      lastYtUiSampleRef.current = 0;
      lastYtDurationSampleRef.current = 0;
      return;
    }
    let cancelled = false;
    const cleanupTarget = { current: null as YtPlayerApi | null };
    void (async () => {
      await loadYoutubeIframeApi();
      if (cancelled || typeof window === "undefined" || !window.YT?.Player) {
        return;
      }
      const host = ytHostRef.current;
      if (!host) {
        return;
      }
      const player = new window.YT.Player(host, {
        videoId: youtubeId,
        width: "100%",
        height: "100%",
        playerVars: {
          /** Ẩn UI mặc định — Watch Together dùng thanh điều khiển riêng */
          controls: 0,
          /** Ẩn nút fullscreen trong iframe (đã có expand ở custom bar) */
          fs: 0,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          iv_load_policy: 3,
          /** Do not force captions on at embed time */
          cc_load_policy: 0,
          /** Giảm phím tắt trong iframe; tránh focus UI phụ */
          disablekb: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (e) => {
            if (cancelled) {
              return;
            }
            ytPlayerRef.current = e.target;
            setYtReady(true);
            window.requestAnimationFrame(() => {
              const host = ytHostRef.current;
              if (!host) return;
              const w = host.clientWidth;
              const h = host.clientHeight;
              if (w > 0 && h > 0) {
                try {
                  e.target.setSize?.(w, h);
                } catch {
                  /* ignore */
                }
              }
            });
            try {
              const d = e.target.getDuration();
              if (Number.isFinite(d) && d > 0) {
                setDuration(d);
              }
              e.target.setVolume(volumeRef.current * 100);
              const qs = e.target.getAvailableQualityLevels();
              if (qs?.length) setAvailableQualities(qs);
            } catch {
              /* ignore */
            }
            window.requestAnimationFrame(() => {
              try {
                applyYoutubeCaptionsPreference(
                  e.target,
                  ccEnabledRef.current,
                );
              } catch {
                /* ignore */
              }
            });
            const pending = pendingYoutubeSyncRef.current;
            if (
              pending &&
              pending.source === "youtube" &&
              pending.youtubeId === youtubeIdRef.current
            ) {
              applyingRemote.current = true;
              try {
                applyRemoteYoutubeState(
                  e.target,
                  pending.currentTime,
                  pending.playing,
                  pending.playing ? notifyRemotePlayBlocked : undefined,
                );
              } finally {
                window.requestAnimationFrame(() => {
                  applyingRemote.current = false;
                });
              }
              pendingYoutubeSyncRef.current = null;
            }
            void publishStateRef.current();
          },
          onStateChange: (ev) => {
            if (cancelled || applyingRemote.current) {
              return;
            }
            const st = ev.data;
            setPlaying(st === YT_STATE_PLAYING);
            if (st === YT_STATE_PLAYING) {
              clearPartnerPlayGate();
              if (!ccEnabledRef.current) {
                try {
                  applyYoutubeCaptionsPreference(ev.target, false);
                } catch {
                  /* ignore */
                }
              }
            }
            try {
              const qs = ev.target.getAvailableQualityLevels();
              if (qs?.length) setAvailableQualities(qs);
              setQuality(ev.target.getPlaybackQuality());
            } catch { /* ignore */ }
            if (st === YT_STATE_PLAYING || st === YT_STATE_PAUSED) {
              void publishStateRef.current();
            }
          },
        },
      });
      if (cancelled) {
        try {
          player.destroy();
        } catch {
          /* ignore */
        }
        return;
      }
      cleanupTarget.current = player;
    })();
    return () => {
      cancelled = true;
      setYtReady(false);
      ytPlayerRef.current = null;
      try {
        cleanupTarget.current?.destroy();
      } catch {
        /* ignore */
      }
      cleanupTarget.current = null;
    };
  }, [youtubeId, notifyRemotePlayBlocked, clearPartnerPlayGate]);

  /** Keep IFrame API player dimensions matched to the 16:9 frame (avoids letterboxing). */
  useEffect(() => {
    if (!youtubeId || !ytReady) {
      return;
    }
    const host = ytHostRef.current;
    const player = ytPlayerRef.current;
    if (!host || !player) {
      return;
    }
    const sync = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (w > 0 && h > 0) {
        try {
          player.setSize?.(w, h);
        } catch {
          /* ignore */
        }
      }
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(host);
    document.addEventListener("fullscreenchange", sync);
    return () => {
      ro.disconnect();
      document.removeEventListener("fullscreenchange", sync);
    };
  }, [youtubeId, ytReady, stageFullscreen]);

  /** Cập nhật thời gian / duration từ YouTube player */
  useEffect(() => {
    if (!youtubeId || !ytReady) {
      return;
    }
    const id = window.setInterval(() => {
      if (scrubbingRef.current || applyingRemote.current) {
        return;
      }
      const p = ytPlayerRef.current;
      if (!p) {
        return;
      }
      try {
        const ct = p.getCurrentTime();
        if (Math.abs(ct - lastYtUiSampleRef.current) >= 0.05) {
          lastYtUiSampleRef.current = ct;
          setUiTime(ct);
        }
        const dur = p.getDuration();
        if (
          Number.isFinite(dur)
          && dur > 0
          && Math.abs(dur - lastYtDurationSampleRef.current) > 0.25
        ) {
          lastYtDurationSampleRef.current = dur;
          setDuration(dur);
        }
      } catch {
        /* ignore */
      }
    }, 300);
    return () => window.clearInterval(id);
  }, [youtubeId, ytReady]);

  /** YouTube sometimes re-enables auto-captions mid-play; keep them off unless CC is on. */
  useEffect(() => {
    if (!youtubeId || !ytReady || ccEnabled) {
      return;
    }
    const id = window.setInterval(() => {
      const p = ytPlayerRef.current;
      if (!p) return;
      try {
        applyYoutubeCaptionsPreference(p, false);
      } catch {
        /* ignore */
      }
    }, 2800);
    return () => window.clearInterval(id);
  }, [youtubeId, ytReady, ccEnabled]);

  /** Khi đã có nguồn phát và có người trong phòng — xin state để bắt kịp play/pause */
  useEffect(() => {
    if (room.state !== ConnectionState.Connected) {
      return;
    }
    if (room.remoteParticipants.size === 0) {
      return;
    }
    if (!objectUrl && !(youtubeId && ytReady)) {
      return;
    }
    const id = window.setTimeout(() => {
      void publishRequest();
    }, 400);
    return () => window.clearTimeout(id);
  }, [
    objectUrl,
    youtubeId,
    ytReady,
    room.state,
    room.remoteParticipants.size,
    publishRequest,
  ]);

  /** Heartbeat khi đang phát — tránh lỡ gói đồng bộ đầu tiên */
  useEffect(() => {
    if (!playing || room.state !== ConnectionState.Connected) {
      return;
    }
    if (room.remoteParticipants.size === 0) {
      return;
    }
    if (!objectUrl && !(youtubeId && ytReady)) {
      return;
    }
    const id = window.setInterval(() => {
      if (applyingRemote.current) {
        return;
      }
      void publishState();
    }, 8000);
    return () => window.clearInterval(id);
  }, [
    playing,
    objectUrl,
    youtubeId,
    ytReady,
    room.state,
    room.remoteParticipants.size,
    publishState,
  ]);

  /** Push https file URL + subtitles to peers even while paused (heartbeat only runs when playing). */
  useEffect(() => {
    if (room.state !== ConnectionState.Connected) {
      return;
    }
    if (room.remoteParticipants.size === 0) {
      return;
    }
    if (youtubeId) {
      return;
    }
    if (!objectUrl || objectUrl.startsWith("blob:")) {
      return;
    }
    if (!isAllowedSyncedMediaUrl(objectUrl)) {
      return;
    }
    const id = window.setTimeout(() => {
      void publishState();
    }, 250);
    return () => window.clearTimeout(id);
  }, [
    objectUrl,
    subtitleUrl,
    youtubeId,
    publishState,
    room.remoteParticipants.size,
    room.state,
  ]);

  const onLocalInteraction = useCallback(() => {
    if (applyingRemote.current) {
      return;
    }
    void publishState();
  }, [publishState]);

  const onSeeked = useCallback(() => {
    if (applyingRemote.current) {
      return;
    }
    const now = Date.now();
    if (now - lastSeekBroadcast.current < SEEK_BROADCAST_MS) {
      return;
    }
    lastSeekBroadcast.current = now;
    void publishState();
  }, [publishState]);

  const ingestPickedFile = useCallback((f: File | null) => {
    activePlaylistFolderRef.current = null;
    activeMediaTitleRef.current = f ? stripExt(f.name || "Video") : "";
    setYoutubeId(null);
    setSubtitleUrl("");
    if (f && /\.mkv$/i.test(f.name)) {
      toast.warning(t("watchFileMkvWarning"), { autoClose: 12_000 });
    }
    if (
      f
      && room.state === ConnectionState.Connected
      && room.remoteParticipants.size > 0
    ) {
      toast.info(t("watchLocalFileNotSynced"), { autoClose: 7000 });
    }
    setFileVideoLoadState(f ? "loading" : "idle");
    setCloudSourceMp4Url(null);
    setHlsPackaging(false);
    setPlaybackKind(f ? "progressive" : null);
    setObjectUrl((prev) => {
      if (prev && prev.startsWith("blob:")) {
        URL.revokeObjectURL(prev);
      }
      if (!f) {
        return null;
      }
      return URL.createObjectURL(f);
    });
  }, [room.remoteParticipants.size, room.state, t]);

  const requestHlsTranscode = useCallback(
    (sourceKey: string, mp4Url: string, opts?: { quiet?: boolean }) => {
      if (!opts?.quiet) {
        toast.info(t("watchHlsTranscoding"), { autoClose: 6000 });
      }
      setHlsPackaging(true);
      void (async () => {
        try {
          const res = await authFetch("/api/r2/transcode-hls", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ key: sourceKey }),
          });
          if (!res.ok) {
            setHlsPackaging(false);
            toast.warning(t("watchHlsTranscodeFailed"), { autoClose: 8000 });
            return;
          }
          const data = (await res.json()) as { hlsUrl?: string; skipped?: boolean };
          if (data.skipped || !data.hlsUrl) {
            setHlsPackaging(false);
            return;
          }
          const cur = objectUrlRef.current;
          const mp4 = cloudSourceMp4UrlRef.current ?? mp4Url;
          if (
            cur === mp4
            || cur === data.hlsUrl
            || cur === mp4Url
            || (mp4 && isR2PublicMoviesUrl(cur ?? ""))
          ) {
            const v = videoRef.current;
            upgradeToHls(data.hlsUrl, {
              time: v?.currentTime ?? 0,
              playing: Boolean(v && !v.paused),
            });
          }
        }
        catch {
          setHlsPackaging(false);
          toast.warning(t("watchHlsTranscodeFailed"), { autoClose: 8000 });
        }
      })();
    },
    [t, upgradeToHls],
  );

  useWatchCloudPlaybackUpgrade({
    mp4Url: cloudSourceMp4Url,
    playbackKind,
    videoRef,
    fileBuffering,
    onUpgrade: upgradeToHls,
    requestHlsTranscode,
  });

  const ingestCloudUrl = useCallback(
    (url: string) => {
      if (!activeMediaTitleRef.current) {
        activeMediaTitleRef.current = titleFromMediaUrl(url);
      }
      setYoutubeId(null);
      setYoutubeUrlDraft("");
      if (isLikelyUnsupportedBrowserVideoUrl(url)) {
        toast.warning(t("watchFileMkvWarning"), { autoClose: 12_000 });
      }
      setFileVideoLoadState("loading");
      setFileBuffering(false);
      const target = applyCloudPlaybackTarget(url);
      void resolveWatchPlaybackUrlClient(url).then(({ url: playbackUrl, kind }) => {
        if (objectUrlRef.current === playbackUrl) {
          return;
        }
        setPlaybackKind(kind);
        setObjectUrl((prev) => {
          if (prev && prev.startsWith("blob:")) {
            URL.revokeObjectURL(prev);
          }
          return playbackUrl;
        });
      });
      if (target.mp4Url) {
        const key = r2KeyFromPublicUrl(target.mp4Url);
        if (key) {
          requestHlsTranscode(key, target.mp4Url, { quiet: true });
        }
      }
    },
    [applyCloudPlaybackTarget, requestHlsTranscode, t],
  );

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    ingestPickedFile(f);
    e.target.value = "";
  };

  const onVideoDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    setFileDropActive(true);
  }, []);

  const onVideoDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    const next = e.relatedTarget;
    if (next instanceof Node && e.currentTarget.contains(next)) {
      return;
    }
    setFileDropActive(false);
  }, []);

  const onVideoDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setFileDropActive(false);
      const f = e.dataTransfer.files?.[0];
      if (!f) {
        return;
      }
      const ok =
        f.type.startsWith("video/") ||
        /\.(mkv|webm|mp4|mov|m4v)$/i.test(f.name);
      if (!ok) {
        toast.error(t("watchDropInvalidType"));
        return;
      }
      ingestPickedFile(f);
    },
    [ingestPickedFile, t],
  );

  const loadYoutubeFromRaw = useCallback(
    (raw: string) => {
      const id = parseYouTubeVideoId(raw.trim());
      if (!id) {
        toast.error(t("watchYoutubeInvalidUrl"));
        return;
      }
            setSubtitleUrl("");
      if (objectUrl && objectUrl.startsWith("blob:")) {
        URL.revokeObjectURL(objectUrl);
        setObjectUrl(null);
      }
      setPlaybackKind(null);
      setYoutubeUrlDraft("");
      setYoutubeId(id);
      const lp = room.localParticipant;
      if (lp && room.state === ConnectionState.Connected) {
        void (async () => {
          try {
            await lp.publishData(
              encodeWatchSync({
                v: 1,
                kind: "state",
                currentTime: 0,
                playing: false,
                sentAt: Date.now(),
                source: "youtube",
                youtubeId: id,
              }),
              { reliable: true, topic: WATCH_SYNC_TOPIC },
            );
          } catch {
            /* ignore */
          }
        })();
      }
    },
    [objectUrl, room, t],
  );

  const loadYoutubeFromDraft = useCallback(() => {
    activePlaylistFolderRef.current = null;
    loadYoutubeFromRaw(youtubeUrlDraft);
  }, [loadYoutubeFromRaw, youtubeUrlDraft]);

  const loadFromPlaylistUrl = useCallback(
        (clip: WatchPlaylistClip) => {
            const folder = (clip.folderName || "").trim() || null;
            const url = (clip.youtubeUrl || "").trim();
            activeMediaTitleRef.current =
              (clip.title || "").trim() || titleFromMediaUrl(url);
            if (room.state !== ConnectionState.Connected) {
              toast.info(t("watchPlaylistOfflineHint"), { autoClose: 8000 });
            }
            const id = parseYouTubeVideoId(url);
      if (id) {
                setSubtitleUrl("");
                loadYoutubeFromRaw(url);
      } else {
            setSubtitleUrl((clip.subtitleUrl || "").trim());
            ingestCloudUrl(url);
            if (isR2PublicMoviesUrl(url)) {
              const key = r2KeyFromPublicUrl(url);
              if (key) {
                requestHlsTranscode(key, url, { quiet: true });
              }
            } else if (isWatchDriveStreamUrl(url)) {
              /* Drive sync folder — progressive stream only (no HLS). */
            }
      }
            activePlaylistFolderRef.current = folder;
    },
    [ingestCloudUrl, loadYoutubeFromRaw, requestHlsTranscode, room.state, t],
  );

  const leave = async () => {
    await room.disconnect();
    watchParty?.clearSession();
    router.push("/watch");
  };

  useEffect(() => {
    if (!user) {
      setDriveReady(false);
      return;
    }
    void authFetch("/api/watch-drive/status")
      .then(async (res) => {
        if (!res.ok) {
          setDriveReady(false);
          return;
        }
        const data = (await res.json()) as { ok?: boolean };
        setDriveReady(Boolean(data.ok));
      })
      .catch(() => setDriveReady(false));
  }, [user]);

  const fetchCloudFolders = useCallback(async () => {
    try {
      const res = await authFetch("/api/watch-playlist");
      if (!res.ok) {
        return;
      }
      const data = (await res.json()) as { clips?: { folderName?: string }[] };
      const uniq = new Set<string>();
      uniq.add("General");
      for (const c of data.clips ?? []) {
        const f = typeof c.folderName === "string" ? c.folderName.trim() : "";
        if (f) {
          uniq.add(f);
        }
      }
      setCloudFolders([...uniq].sort((a, b) => a.localeCompare(b)));
    } catch {
      /* ignore */
    }
  }, []);

  /**
   * Large videos cannot POST through Netlify (~6MB body limit at the edge → empty 400).
   * Presign on our API (small JSON), then PUT file bytes directly to R2. Subtitles stay on /api/r2/upload.
   */
  const startDriveUpload = useCallback(
    (file: File) => {
      if (!user) {
        toast.info(t("watchPlaylistLogin"));
        return;
      }
      if (!driveReady) {
        toast.error(t("watchDriveNotConfigured"));
        return;
      }
      setUploadViaDrive(true);
      setUploading(true);
      setUploadPct(0);
      uploadPctDedupeRef.current = -1;

      void (async () => {
        let uploadFile = file;
        if (shouldApplyMp4Faststart(file)) {
          try {
            uploadFile = await applyMp4Faststart(file, (pct) => {
              if (pct !== uploadPctDedupeRef.current) {
                uploadPctDedupeRef.current = pct;
                setUploadPct(pct);
              }
            });
          } catch {
            toast.warning(t("watchFaststartSkipped"), { autoClose: 8000 });
            uploadFile = file;
          }
        }

        const form = new FormData();
        form.append("file", uploadFile, uploadFile.name);

        const xhr = new XMLHttpRequest();
        xhr.open("POST", "/api/watch-drive/upload");
        const token = getAuthToken();
        if (token) {
          xhr.setRequestHeader("Authorization", `Bearer ${token}`);
        }

        xhr.upload.onprogress = (e) => {
          if (!e.lengthComputable) {
            return;
          }
          const pct = Math.max(
            0,
            Math.min(100, Math.round((e.loaded / e.total) * 100)),
          );
          if (pct !== uploadPctDedupeRef.current) {
            uploadPctDedupeRef.current = pct;
            setUploadPct(pct);
          }
        };
        xhr.onerror = () => {
          setUploadViaDrive(false);
          setUploading(false);
          toast.error(t("watchDriveUploadFailed"));
        };
        xhr.onload = async () => {
          try {
            if (xhr.status < 200 || xhr.status >= 300) {
              let msg = t("watchDriveUploadFailed");
              try {
                const err = JSON.parse(xhr.responseText) as { error?: string };
                if (err.error) {
                  msg = err.error;
                }
              } catch {
                /* ignore */
              }
              toast.error(msg);
              return;
            }
            const data = JSON.parse(xhr.responseText) as {
              url?: string;
              key?: string;
              fileId?: string;
            };
            if (!data.url || !data.key) {
              toast.error(t("watchDriveUploadFailed"));
              return;
            }
            await fetchCloudFolders();
            const title = stripExt(uploadFile.name || "Video");
            activeMediaTitleRef.current = title;
            ingestCloudUrl(data.url);
            setCloudDraft({
              url: data.url,
              key: data.key,
              suggestedTitle: title,
            });
            setCloudTitle(title);
            setCloudFolder("General");
          } catch {
            toast.error(t("watchDriveUploadFailed"));
          } finally {
            setUploadViaDrive(false);
            setUploading(false);
          }
        };
        xhr.send(form);
      })();
    },
    [driveReady, fetchCloudFolders, ingestCloudUrl, t, user],
  );

  const startCloudUpload = useCallback(
    (file: File) => {
      if (!user) {
        toast.info(t("watchPlaylistLogin"));
        return;
      }
      setUploadViaDrive(false);
      setUploading(true);
      setUploadPct(0);
      uploadPctDedupeRef.current = -1;

      void (async () => {
        let uploadFile = file;
        if (shouldApplyMp4Faststart(file)) {
          try {
            uploadFile = await applyMp4Faststart(file, (pct) => {
              if (pct !== uploadPctDedupeRef.current) {
                uploadPctDedupeRef.current = pct;
                setUploadPct(pct);
              }
            });
          } catch {
            toast.warning(t("watchFaststartSkipped"), { autoClose: 8000 });
            uploadFile = file;
          }
        }

        const contentType = inferVideoContentTypeForPresign(uploadFile);

        const presignRes = await authFetch("/api/r2/presign", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileName: uploadFile.name,
            contentType,
            size: uploadFile.size,
          }),
        });

        if (!presignRes.ok) {
          setUploading(false);
          try {
            const err = (await presignRes.json()) as { error?: string };
            toast.error(err?.error || `HTTP ${presignRes.status}`);
          } catch {
            toast.error(`Upload failed (HTTP ${presignRes.status})`);
          }
          return;
        }

        const presign = (await presignRes.json()) as {
          uploadUrl?: string;
          url?: string;
          key?: string;
          contentType?: string;
        };

        if (!presign.uploadUrl || !presign.url || !presign.key || !presign.contentType) {
          setUploading(false);
          toast.error(t("watchCloudUploadFailed"));
          return;
        }

        const uploadUrl = presign.uploadUrl;
        const publicUrl = presign.url;
        const objectKey = presign.key;
        const putContentType = presign.contentType;

        const xhr = new XMLHttpRequest();
        xhr.open("PUT", uploadUrl);
        xhr.setRequestHeader("Content-Type", putContentType);

        xhr.upload.onprogress = (e) => {
          if (!e.lengthComputable) {
            return;
          }
          const pct = Math.max(
            0,
            Math.min(100, Math.round((e.loaded / e.total) * 100)),
          );
          if (pct !== uploadPctDedupeRef.current) {
            uploadPctDedupeRef.current = pct;
            setUploadPct(pct);
          }
        };
        xhr.onerror = () => {
          setUploading(false);
          toast.error(t("watchCloudUploadFailed"));
        };
        xhr.onload = async () => {
          try {
            if (xhr.status < 200 || xhr.status >= 300) {
              toast.error(`Upload failed (HTTP ${xhr.status})`);
              return;
            }
            await fetchCloudFolders();
            const title = stripExt(uploadFile.name || "Video");
            activeMediaTitleRef.current = title;
            ingestCloudUrl(publicUrl);
            setCloudDraft({
              url: publicUrl,
              key: objectKey,
              suggestedTitle: title,
            });
            setCloudTitle(title);
            setCloudFolder("General");
            if (shouldTranscodeToHls(uploadFile)) {
              requestHlsTranscode(objectKey, publicUrl);
            }
          } catch {
            toast.error(t("watchCloudUploadFailed"));
          } finally {
            setUploading(false);
          }
        };
        xhr.send(uploadFile);
      })();
    },
    [fetchCloudFolders, ingestCloudUrl, requestHlsTranscode, t, user],
  );

  const onCloudFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    e.target.value = "";
    if (!f) {
      return;
    }
    const ok =
      f.type.startsWith("video/") || /\.(mkv|webm|mp4|mov|m4v)$/i.test(f.name);
    if (!ok) {
      toast.error(t("watchDropInvalidType"));
      return;
    }
    startCloudUpload(f);
  };

  const onDriveFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    e.target.value = "";
    if (!f) {
      return;
    }
    const ok =
      f.type.startsWith("video/") || /\.(mkv|webm|mp4|mov|m4v)$/i.test(f.name);
    if (!ok) {
      toast.error(t("watchDropInvalidType"));
      return;
    }
    startDriveUpload(f);
  };

  const subtitleInputRef = useRef<HTMLInputElement>(null);
  const startSubtitleUpload = useCallback(
    (file: File) => {
      if (!user) {
        toast.info(t("watchPlaylistLogin"));
        return;
      }
      if (!cloudDraft) {
        return;
      }
      setSubtitleUploading(true);
      setSubtitlePct(0);
      subtitlePctDedupeRef.current = -1;
      const fd = new FormData();
      fd.append("kind", "subtitle");
      fd.append("file", file);
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/r2/upload");
      const token = getAuthToken();
      if (token) {
        xhr.setRequestHeader("Authorization", `Bearer ${token}`);
      }
      xhr.upload.onprogress = (e) => {
        if (!e.lengthComputable) {
          return;
        }
        const pct = Math.max(0, Math.min(100, Math.round((e.loaded / e.total) * 100)));
        if (pct !== subtitlePctDedupeRef.current) {
          subtitlePctDedupeRef.current = pct;
          setSubtitlePct(pct);
        }
      };
      xhr.onerror = () => {
        setSubtitleUploading(false);
        toast.error(t("watchSubtitleUploadFailed"));
      };
      xhr.onload = () => {
        try {
          if (xhr.status < 200 || xhr.status >= 300) {
            try {
              const err = JSON.parse(xhr.responseText || "{}") as { error?: string };
              toast.error(err?.error || `HTTP ${xhr.status}`);
            } catch {
              toast.error(`Upload failed (HTTP ${xhr.status})`);
            }
            return;
          }
          const data = JSON.parse(xhr.responseText || "{}") as { url?: string; key?: string };
          if (!data.url || !data.key) {
            throw new Error("bad response");
          }
          setSubtitleDraft({ url: data.url, key: data.key, name: file.name || "subtitle" });
          toast.success(t("watchSubtitleUploaded"));
        } catch {
          toast.error(t("watchSubtitleUploadFailed"));
        } finally {
          setSubtitleUploading(false);
        }
      };
      xhr.send(fd);
    },
    [cloudDraft, t, user],
  );

  const onSubtitleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    e.target.value = "";
    if (!f) {
      return;
    }
    const ok =
      /\.(srt|vtt)$/i.test(f.name) || f.type === "text/vtt" || f.type.startsWith("text/");
    if (!ok) {
      toast.error(t("watchSubtitleInvalidType"));
      return;
    }
    startSubtitleUpload(f);
  };

  const searchSubtitles = useCallback(async (q: string) => {
    if (!q.trim()) {
      return;
    }
    setSubtitleSearching(true);
    try {
      const url = new URL("/api/subtitles/search", window.location.origin);
      url.searchParams.set("query", q.trim());
      url.searchParams.set("languages", "en");
      const res = await authFetch(url.toString());
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as unknown;
        const msg =
          typeof err === "object" && err && "error" in err && typeof (err as { error?: unknown }).error === "string"
            ? (err as { error: string }).error
            : `HTTP ${res.status}`;
        toast.error(msg);
        return;
      }
      const json = (await res.json()) as { results?: { fileId: number; title: string; lang: string; downloads: number }[] };
      setSubtitleResults(Array.isArray(json.results) ? json.results.slice(0, 20) : []);
    } catch {
      toast.error(t("watchSubtitleSearchFailed"));
    } finally {
      setSubtitleSearching(false);
    }
  }, [t]);

  useEffect(() => {
    if (!subtitleSearchOpen && !playbackSubtitleSearchOpen) {
      return;
    }
    void searchSubtitles(debouncedSubtitleQuery);
  }, [
    debouncedSubtitleQuery,
    playbackSubtitleSearchOpen,
    searchSubtitles,
    subtitleSearchOpen,
  ]);

  const importSubtitleByFileId = useCallback(
    async (fileId: number, mode: "draft" | "playback") => {
      if (mode === "playback" && !user) {
        toast.info(t("watchPlaylistLogin"));
        return;
      }
      setSubtitleSearching(true);
      try {
        const titleHint =
          mode === "draft"
            ? cloudTitle || cloudDraft?.suggestedTitle || "subtitle"
            : activeMediaTitleRef.current || "subtitle";
        const res = await authFetch("/api/subtitles/download", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileId,
            fileName: `${titleHint.slice(0, 80)}.srt`,
          }),
        });
        if (!res.ok) {
          const err = (await res.json().catch(() => ({}))) as unknown;
          const msg =
            typeof err === "object" && err && "error" in err && typeof (err as { error?: unknown }).error === "string"
              ? (err as { error: string }).error
              : `HTTP ${res.status}`;
          toast.error(msg);
          return;
        }
        const data = (await res.json()) as { url?: string; key?: string };
        if (data.url && data.key) {
          if (mode === "draft") {
            setSubtitleDraft({ url: data.url, key: data.key, name: "opensubtitles" });
            setSubtitleSearchOpen(false);
          } else {
            subtitleRawRef.current = null;
            setSubtitleDelay(0);
            setSubtitleUrl(data.url);
          }
          toast.success(t("watchSubtitleImported"));
        }
      } catch {
        toast.error(t("watchSubtitleSearchFailed"));
      } finally {
        setSubtitleSearching(false);
      }
    },
    [cloudDraft, cloudTitle, t, user],
  );

  const saveCloudClip = useCallback(async () => {
    if (!cloudDraft || cloudSaving) {
      return;
    }
    setCloudSaving(true);
    try {
      const res = await authFetch("/api/watch-playlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folderName: cloudFolder.trim() || "General",
          title: (cloudTitle.trim() || cloudDraft.suggestedTitle).slice(0, 200),
          youtubeUrl: cloudDraft.url,
          subtitleUrl: subtitleDraft?.url || "",
          sortOrder: 0,
        }),
      });
      if (!res.ok) {
        throw new Error(String(res.status));
      }
      const data = (await res.json()) as { clip?: unknown };
      window.dispatchEvent(
        new CustomEvent("watch-playlist-changed", {
          detail: { clip: data.clip },
        }),
      );
      toast.success(t("watchCloudSaved"));
      setCloudDraft(null);
      setSubtitleDraft(null);
    } catch {
      toast.error(t("watchPlaylistSaveError"));
    } finally {
      setCloudSaving(false);
    }
  }, [cloudDraft, cloudFolder, cloudSaving, cloudTitle, subtitleDraft, t]);

  useEffect(() => {
    if (gainNodeRef.current) {
      gainNodeRef.current.gain.value = micGain;
    }
  }, [micGain]);

  const toggleMic = useCallback(async () => {
    try {
      if (isMicrophoneEnabled) {
        if (customMicTrackRef.current) {
          await localParticipant.unpublishTrack(customMicTrackRef.current);
          customMicTrackRef.current.stop();
          customMicTrackRef.current = null;
        } else {
          await localParticipant.setMicrophoneEnabled(false);
        }
        if (audioCtxRef.current) {
          audioCtxRef.current.close().catch(() => {});
          audioCtxRef.current = null;
          gainNodeRef.current = null;
        }
        if (rawMicStreamRef.current) {
          rawMicStreamRef.current.getTracks().forEach((t) => t.stop());
          rawMicStreamRef.current = null;
        }
      } else {
        const rawStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        rawMicStreamRef.current = rawStream;
        const ctx = new AudioContext();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(rawStream);
        const gain = ctx.createGain();
        gain.gain.value = micGain;
        gainNodeRef.current = gain;
        const dest = ctx.createMediaStreamDestination();
        source.connect(gain);
        gain.connect(dest);
        const processedTrack = dest.stream.getAudioTracks()[0];
        if (!processedTrack) throw new Error("no processed track");
        const localTrack = new LocalAudioTrack(processedTrack, undefined, false, ctx);
        customMicTrackRef.current = localTrack;
        await localParticipant.publishTrack(localTrack, { source: Track.Source.Microphone });
      }
    } catch {
      toast.error(t("meetsMicToggleFailed"));
    }
  }, [localParticipant, isMicrophoneEnabled, micGain, t]);

  const connected = room.state === ConnectionState.Connected;

  const peopleCount = 1 + room.remoteParticipants.size;
  const peopleLabel =
    peopleCount === 1
      ? t("meetsPeopleOne")
      : t("meetsPeopleMany").replace("{n}", String(peopleCount));
  const peopleTitle = (() => {
    const lp = room.localParticipant;
    const parts: string[] = [];
    if (lp) {
      parts.push(lp.name?.trim() ? lp.name : lp.identity);
    }
    for (const p of room.remoteParticipants.values()) {
      parts.push(p.name?.trim() ? p.name : p.identity);
    }
    return parts.join(", ");
  })();

  const displayTime = scrubbing ? scrubTime : uiTime;
  const durationSafe = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const hasMedia = Boolean(objectUrl || (youtubeId && ytReady));
  const showEmptyStage = !objectUrl && !youtubeId;

  const watchMediaKey = useMemo(
    () =>
      watchPartyMediaStorageKey(
        youtubeId,
        objectUrl && !objectUrl.startsWith("blob:") ? objectUrl : null,
        roomDisplayName,
      ),
    [youtubeId, objectUrl, roomDisplayName],
  );

  const fileLoadFailed =
    Boolean(objectUrl) && !youtubeId && fileVideoLoadState === "error";

  const setVideoFitMode = useCallback((fit: WatchVideoFit) => {
    setVideoFit(fit);
    try {
      localStorage.setItem(WATCH_VIDEO_FIT_KEY, fit);
    } catch {
      /* ignore */
    }
  }, []);

  const patchSubtitleStyle = useCallback((patch: Partial<SubtitleStylePrefs>) => {
    setSubtitleStyle((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(WATCH_SUBTITLE_STYLE_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const subtitleFontPx =
    subtitleStyle.size === "custom"
      ? subtitleStyle.customPx
      : SUBTITLE_PRESET_PX[subtitleStyle.size];

  useEffect(() => {
    if (!hasMedia) {
      autoCollapsedSourceBarRef.current = false;
      setSourceBarOpen(true);
      return;
    }
    if (!autoCollapsedSourceBarRef.current) {
      autoCollapsedSourceBarRef.current = true;
      setSourceBarOpen(false);
    }
  }, [hasMedia]);

  const handleSeekScrubStart = useCallback(() => {
    if (youtubeId && ytPlayerRef.current && durationSafe > 0) {
      try {
        scrubbingRef.current = true;
        setScrubbing(true);
        setScrubTime(ytPlayerRef.current.getCurrentTime());
      } catch {
        /* ignore */
      }
      return;
    }
    const v = videoRef.current;
    if (!v?.src || durationSafe <= 0) return;
    scrubbingRef.current = true;
    setScrubbing(true);
    setScrubTime(v.currentTime);
  }, [youtubeId, durationSafe]);

  const handleSeekScrubChange = useCallback(
    (x: number) => {
      if (!Number.isFinite(x)) return;
      if (youtubeId && ytPlayerRef.current) {
        ytPlayerRef.current.seekTo(x, true);
        setScrubTime(x);
        return;
      }
      const v = videoRef.current;
      if (!v?.src) return;
      setScrubTime(x);
      pendingScrubTimeRef.current = x;
    },
    [youtubeId],
  );

  const handleSeekScrubEnd = useCallback(() => {
    const wasScrubbing = scrubbingRef.current;
    scrubbingRef.current = false;
    setScrubbing(false);

    if (youtubeId && ytPlayerRef.current) {
      try {
        setUiTime(ytPlayerRef.current.getCurrentTime());
      } catch {
        /* ignore */
      }
      if (wasScrubbing) {
        void publishState();
      }
      return;
    }

    const v = videoRef.current;
    const target = pendingScrubTimeRef.current;
    pendingScrubTimeRef.current = null;

    if (v?.src && target != null && Number.isFinite(target)) {
      v.currentTime = target;
      setUiTime(target);
    } else if (v?.src) {
      setUiTime(v.currentTime);
    }

    if (wasScrubbing) {
      void publishState();
    }
  }, [publishState, youtubeId]);

  const togglePlay = () => {
    if (youtubeId && ytPlayerRef.current) {
      const p = ytPlayerRef.current;
      try {
        if (p.getPlayerState() === YT_STATE_PLAYING) {
          p.pauseVideo();
        } else {
          p.playVideo();
          clearPartnerPlayGate();
        }
      } catch {
        /* ignore */
      }
      void publishState();
      return;
    }
    const v = videoRef.current;
    if (!v || !objectUrl) {
      return;
    }
    if (v.paused) {
      void v
        .play()
        .then(() => {
          clearPartnerPlayGate();
        })
        .catch(() => {
          /* autoplay / gesture */
        });
    } else {
      v.pause();
    }
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    if (youtubeId && ytPlayerRef.current) {
      try { ytPlayerRef.current.setVolume(next ? 0 : Math.round(volume * 100)); } catch { /* ignore */ }
    } else {
      const v = videoRef.current;
      if (v) v.muted = next;
    }
  };

  const handleSpeedChange = (rate: number) => {
    setSpeed(rate);
    setShowSettings(false);
    if (youtubeId && ytPlayerRef.current) {
      try { ytPlayerRef.current.setPlaybackRate(rate); } catch { /* ignore */ }
    } else {
      const v = videoRef.current;
      if (v) v.playbackRate = rate;
    }
  };

  const handleQualityChange = (q: string) => {
    setQuality(q);
    setShowSettings(false);
    if (youtubeId && ytPlayerRef.current) {
      try { ytPlayerRef.current.setPlaybackQuality(q); } catch { /* ignore */ }
    }
  };

  const toggleCc = () => {
    const p = ytPlayerRef.current;
    if (!p) return;
    const next = !ccEnabled;
    setCcEnabled(next);
    applyYoutubeCaptionsPreference(p, next);
  };

  const toggleStageFullscreen = () => {
    const el = videoStageRef.current;
    if (!el) return;

    // Exit path
    if (getDocumentFullscreenElement() === el) {
      const doc = document as Document & {
        webkitExitFullscreen?: () => Promise<void>;
        mozCancelFullScreen?: () => void;
      };
      if (doc.webkitExitFullscreen) void doc.webkitExitFullscreen();
      else if (doc.mozCancelFullScreen) doc.mozCancelFullScreen();
      else void document.exitFullscreen();
      return;
    }

    // Enter path — try on wrapper div first (works on desktop + Android).
    // On iOS Safari the div call resolves without error but silently does nothing,
    // so we fall back to native video / iframe fullscreen.
    void (async () => {
      const node = el as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void>;
        mozRequestFullScreen?: () => void;
      };
      let entered = false;
      try {
        if (node.requestFullscreen) {
          await node.requestFullscreen();
          entered = true;
        } else if (node.webkitRequestFullscreen) {
          await node.webkitRequestFullscreen();
          entered = true;
        } else if (node.mozRequestFullScreen) {
          node.mozRequestFullScreen();
          entered = true;
        }
      } catch {
        /* iOS rejects div fullscreen — fall through */
      }

      // Verify it actually worked (iOS accepts the call but doesn't enter FS)
      if (entered && !getDocumentFullscreenElement()) {
        entered = false;
      }

      if (!entered) {
        // iOS fallback: native <video> fullscreen
        const v = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
        if (v?.webkitEnterFullscreen) {
          v.webkitEnterFullscreen();
          return;
        }
        // iOS + YouTube: fullscreen on the embedded <iframe>
        const iframe = ytHostRef.current?.querySelector("iframe") as
          | (HTMLIFrameElement & { webkitRequestFullscreen?: () => Promise<void> })
          | null;
        if (iframe?.webkitRequestFullscreen) {
          void iframe.webkitRequestFullscreen();
        }
      }
    })();
  };

  const onVideoAreaTap = () => {
    if (videoTapClickTimerRef.current) {
      clearTimeout(videoTapClickTimerRef.current);
    }
    videoTapClickTimerRef.current = setTimeout(() => {
      videoTapClickTimerRef.current = null;
      togglePlay();
    }, 220);
  };

  const onVideoAreaDoubleTap = (e: React.MouseEvent) => {
    e.preventDefault();
    if (videoTapClickTimerRef.current) {
      clearTimeout(videoTapClickTimerRef.current);
      videoTapClickTimerRef.current = null;
    }
    toggleStageFullscreen();
  };

  useEffect(() => {
    const syncStageFs = () => {
      const el = videoStageRef.current;
      const v = videoRef.current as (HTMLVideoElement & { webkitDisplayingFullscreen?: boolean }) | null;
      setStageFullscreen(
        Boolean(el && getDocumentFullscreenElement() === el) ||
        Boolean(v?.webkitDisplayingFullscreen),
      );
    };
    document.addEventListener("fullscreenchange", syncStageFs);
    document.addEventListener("webkitfullscreenchange", syncStageFs);
    document.addEventListener("mozfullscreenchange", syncStageFs);
    syncStageFs();
    return () => {
      document.removeEventListener("fullscreenchange", syncStageFs);
      document.removeEventListener("webkitfullscreenchange", syncStageFs);
      document.removeEventListener("mozfullscreenchange", syncStageFs);
    };
  }, []);

  const skipSeconds = useCallback(
    (delta: number) => {
      if (youtubeId && ytPlayerRef.current) {
        const p = ytPlayerRef.current;
        try {
          let next = p.getCurrentTime() + delta;
          if (next < 0) {
            next = 0;
          }
          const maxT = durationSafe > 0 ? durationSafe : p.getDuration();
          if (Number.isFinite(maxT) && maxT > 0 && next > maxT) {
            next = maxT;
          }
          p.seekTo(next, true);
          setUiTime(next);
        } catch {
          /* ignore */
        }
        void publishState();
        return;
      }
      const v = videoRef.current;
      if (!v?.src) {
        return;
      }
      const maxT =
        Number.isFinite(v.duration) && v.duration > 0
          ? v.duration
          : durationSafe;
      const cap = maxT > 0 ? maxT : undefined;
      let next = v.currentTime + delta;
      if (next < 0) {
        next = 0;
      }
      if (cap != null && next > cap) {
        next = cap;
      }
      v.currentTime = next;
      setUiTime(next);
    },
    [durationSafe, youtubeId, publishState],
  );

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[#f9fafb]">
      <RoomAudioRenderer />
      <header className="flex shrink-0 items-center gap-2 border-b border-zinc-200 bg-white px-2 py-1.5 shadow-sm sm:px-3 sm:py-2">
        <Clapperboard
          className="h-4 w-4 shrink-0 text-zinc-700 sm:h-5 sm:w-5"
          aria-hidden
        />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xs font-semibold text-zinc-900 sm:text-sm md:text-base">
            {t("watchTogetherTitle")}
          </h1>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 sm:gap-2">
            <p className="flex min-w-0 items-center gap-1 text-[10px] text-zinc-600 sm:text-[11px]">
              <span
                className="inline-flex max-w-[min(100%,12rem)] items-center gap-1 rounded-md border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-sans"
                title={roomDisplayName}
              >
                <span className="shrink-0 font-medium text-zinc-500 max-sm:hidden">
                  {t("watchRoomLabel")}
                </span>
                <span className="truncate font-mono text-zinc-800">
                  {shortWatchRoomDisplay(roomDisplayName)}
                </span>
              </span>
              {connected ? (
                <span className="shrink-0 text-emerald-600 max-sm:hidden">
                  · {t("watchTogetherConnected")}
                </span>
              ) : null}
            </p>
            {connected ? (
              <span
                className="hidden sm:inline-flex max-w-full shrink-0 items-center gap-1 rounded-md border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-[10px] font-medium text-zinc-700"
                title={peopleTitle}
              >
                <Users className="h-3 w-3 shrink-0 opacity-80" aria-hidden />
                <span className="truncate">{peopleLabel}</span>
              </span>
            ) : null}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={() => {
              void toggleMic();
            }}
            disabled={!connected}
            aria-label={
              isMicrophoneEnabled ? t("meetsMuteMic") : t("meetsUnmuteMic")
            }
            title={
              isMicrophoneEnabled ? t("meetsMuteMic") : t("meetsUnmuteMic")
            }
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border disabled:opacity-50 sm:w-auto sm:gap-1 sm:px-2.5 sm:text-xs ${
              isMicrophoneEnabled
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-zinc-200 bg-white text-zinc-700 shadow-sm"
            }`}
          >
            {isMicrophoneEnabled ? (
              <Mic className="h-3.5 w-3.5 shrink-0" aria-hidden />
            ) : (
              <MicOff className="h-3.5 w-3.5 shrink-0" aria-hidden />
            )}
            {isMicrophoneEnabled ? (
              <MicLevelBars
                level={micLevel}
                className="hidden !h-4 w-[18px] sm:flex"
              />
            ) : null}
          </button>
          {isMicrophoneEnabled && (
            <input
              type="range"
              aria-label={t("watchMicVolumeAria")}
              min={0}
              max={2}
              step={0.05}
              value={micGain}
              onChange={(e) => setMicGain(Number(e.target.value))}
              className="h-1 w-14 shrink-0 cursor-pointer accent-emerald-500 sm:w-16"
              title={t("watchMicVolumeTitle").replace(
                "{pct}",
                String(Math.round(micGain * 100)),
              )}
            />
          )}
          <button
            type="button"
            onClick={() => setChatOpen(true)}
            className="relative inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 shadow-sm lg:hidden"
            aria-label={t("meetsToggleChat")}
          >
            <MessageSquare className="h-3.5 w-3.5" aria-hidden />
            {unreadChatCount > 0 ? (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-0.5 text-[9px] font-bold leading-none text-white ring-2 ring-white">
                {unreadChatCount > 9 ? "9+" : unreadChatCount}
              </span>
            ) : null}
          </button>
          <div className="relative hidden sm:block">
            <WatchPlaylistMenu onPickClip={loadFromPlaylistUrl} />
          </div>
          {hasMedia ? (
            sourceBarOpen ? (
              <button
                type="button"
                onClick={() => setSourceBarOpen(false)}
                className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-zinc-200 bg-white px-2 text-[11px] font-semibold text-zinc-700 shadow-sm hover:bg-zinc-50"
                title={t("watchSourceBarHide")}
                aria-label={t("watchSourceBarHide")}
              >
                <span className="hidden md:inline">{t("watchSourceBarHide")}</span>
                <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setSourceBarOpen(true)}
                className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-zinc-200 bg-white px-2 text-[11px] font-semibold text-zinc-700 shadow-sm hover:bg-zinc-50"
                title={t("watchSourceBarShow")}
                aria-label={t("watchSourceBarShow")}
              >
                <span className="hidden md:inline">{t("watchSourceBarShow")}</span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden />
              </button>
            )
          ) : null}
          <div className="relative sm:hidden">
            <WatchPlaylistMenu onPickClip={loadFromPlaylistUrl} />
          </div>
          {!hasMedia ? (
            <button
              type="button"
              onClick={() => setSourceBarOpen(true)}
              className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-zinc-200 bg-white px-2 text-[11px] font-semibold text-zinc-700 shadow-sm hover:bg-zinc-50 sm:hidden"
              title={t("watchSourceBarShow")}
              aria-label={t("watchSourceBarShow")}
            >
              {t("watchSourceBarShow")}
              <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden />
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => void leave()}
            aria-label={t("meetsLeaveRoom")}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-800 sm:w-auto sm:gap-1 sm:px-2.5 sm:text-xs"
          >
            <LogOut
              className="h-3.5 w-3.5 shrink-0"
              aria-hidden
            />
            <span className="hidden sm:inline">{t("meetsLeaveRoom")}</span>
          </button>
        </div>
      </header>

      {/* Source toolbar — hidden while playing (controls live in header) */}
      {sourceBarOpen || !hasMedia || uploading ? (
      <div
        title={t("watchDropZonePrompt")}
        className="flex shrink-0 flex-col gap-1 border-b border-zinc-200 bg-white px-2 py-1 sm:px-3 sm:py-1.5"
      >
        {(sourceBarOpen || !hasMedia) ? (
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex min-w-0 flex-1 flex-nowrap items-center gap-2 max-sm:overflow-x-auto max-sm:pb-0.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="video/*,.mkv,.webm,.mp4,.mov,.m4v"
              className="sr-only"
              onChange={onFileChange}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="shrink-0 rounded-md bg-zinc-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-zinc-800"
            >
              {t("watchTogetherChooseFile")}
            </button>
            <input
              ref={cloudInputRef}
              type="file"
              accept="video/*,.mkv,.webm,.mp4,.mov,.m4v"
              className="sr-only"
              onChange={onCloudFileChange}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => cloudInputRef.current?.click()}
              className="shrink-0 rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
            >
              {t("watchCloudUpload")}
            </button>
            <input
              ref={driveInputRef}
              type="file"
              accept="video/*,.mkv,.webm,.mp4,.mov,.m4v"
              className="sr-only"
              onChange={onDriveFileChange}
            />
            <button
              type="button"
              disabled={uploading || !driveReady}
              title={driveReady ? t("watchDriveUploadHint") : t("watchDriveNotConfigured")}
              onClick={() => driveInputRef.current?.click()}
              className="shrink-0 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-100 dark:hover:bg-emerald-950/60"
            >
              {t("watchDriveUpload")}
            </button>
            <span
              className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-zinc-400"
              aria-hidden
            >
              {t("watchSourceOr")}
            </span>
            <input
              type="url"
              value={youtubeUrlDraft}
              onChange={(e) => setYoutubeUrlDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  loadYoutubeFromDraft();
                }
              }}
              placeholder={t("watchYoutubePlaceholder")}
              className="h-8 min-w-[6rem] flex-1 rounded-md border border-zinc-200 bg-white px-2 text-xs text-zinc-900 placeholder:text-zinc-400 sm:min-w-[10rem] sm:max-w-md"
              autoComplete="off"
            />
            <button
              type="button"
              onClick={loadYoutubeFromDraft}
              className="shrink-0 rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
            >
              {t("watchYoutubeLoad")}
            </button>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700"
              title={t("watchTogetherHint")}
              aria-label={t("watchTogetherHint")}
            >
              <Info className="h-4 w-4" strokeWidth={2} aria-hidden />
            </button>
          </div>
        </div>
        ) : null}
        {uploading ? (
          <div className="flex min-w-0 items-center gap-2 pb-0.5">
            <div className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-zinc-200">
              <div
                className="h-full bg-zinc-900 transition-[width]"
                style={{ width: `${uploadPct}%` }}
              />
            </div>
            <span className="shrink-0 text-[10px] font-medium tabular-nums text-zinc-600">
              {(uploadViaDrive
                ? t("watchDriveUploading")
                : t("watchCloudUploading")
              ).replace("{pct}", String(uploadPct))}
            </span>
          </div>
        ) : null}
      </div>
      ) : null}

      {showPartnerPlayBanner ? (
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950 sm:text-sm">
          <span className="min-w-0 leading-snug">
            {t("watchPartnerPlayingTapPlay")}
          </span>
          <button
            type="button"
            onClick={() => {
              if (youtubeId && ytPlayerRef.current) {
                try {
                  ytPlayerRef.current.playVideo();
                  clearPartnerPlayGate();
                } catch {
                  /* still blocked */
                }
                return;
              }
              const v = videoRef.current;
              if (!v?.src) {
                return;
              }
              void v
                .play()
                .then(() => {
                  clearPartnerPlayGate();
                })
                .catch(() => {
                  /* still blocked */
                });
            }}
            className="shrink-0 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-amber-500"
          >
            {t("watchPlayTogether")}
          </button>
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div
          className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden px-2 pb-2 pt-1.5 sm:gap-2 sm:px-3 sm:pb-3 sm:pt-2"
          onDragOver={onVideoDragOver}
          onDragLeave={onVideoDragLeave}
          onDrop={onVideoDrop}
        >
          {cloudDraft && typeof document !== "undefined" ? createPortal(
            <div
              className="fixed inset-0 z-[210] flex items-center justify-center bg-black/50 p-4 dark:bg-black/60"
              role="dialog"
              aria-modal="true"
              aria-labelledby="watch-cloud-save-title"
            >
              <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white p-4 shadow-[0_20px_70px_rgba(0,0,0,0.25)] dark:border-zinc-700 dark:bg-zinc-900 dark:shadow-[0_20px_70px_rgba(0,0,0,0.45)]">
                <div
                  id="watch-cloud-save-title"
                  className="mb-3 text-sm font-semibold text-zinc-900 dark:text-zinc-100"
                >
                  {t("watchCloudSaveModalTitle")}
                </div>
                <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                  {t("watchPlaylistFolder")}
                </label>
                <select
                  value={cloudFolder}
                  onChange={(e) => setCloudFolder(e.target.value)}
                  className="mt-1 h-9 w-full rounded-md border border-zinc-200 bg-white px-2 text-xs text-zinc-900 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
                >
                  {cloudFolders.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
                <label className="mt-3 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                  {t("watchPlaylistTitle")}
                </label>
                <input
                  value={cloudTitle}
                  onChange={(e) => setCloudTitle(e.target.value)}
                  className="mt-1 h-9 w-full rounded-md border border-zinc-200 bg-white px-2 text-xs text-zinc-900 placeholder:text-zinc-400 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  placeholder={cloudDraft.suggestedTitle}
                />
                <div className="mt-3">
                  <input
                    ref={subtitleInputRef}
                    type="file"
                    accept=".srt,.vtt,text/vtt"
                    className="sr-only"
                    onChange={onSubtitleFileChange}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={subtitleUploading}
                      onClick={() => subtitleInputRef.current?.click()}
                      className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                    >
                      {t("watchSubtitleUpload")}
                    </button>
                    <button
                      type="button"
                      disabled={subtitleSearching}
                      onClick={() => {
                        setSubtitleSearchOpen((v) => !v);
                        setSubtitleQuery((q) => q || cloudTitle || cloudDraft.suggestedTitle);
                      }}
                      className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                    >
                      {t("watchSubtitleSearch")}
                    </button>
                    <div className="min-w-0 flex-1 truncate text-right text-[11px] text-zinc-600 dark:text-zinc-400">
                      {subtitleDraft?.name ? (
                        <span className="font-medium">{subtitleDraft.name}</span>
                      ) : (
                        <span className="text-zinc-400 dark:text-zinc-500">{t("watchSubtitleOptional")}</span>
                      )}
                    </div>
                  </div>
                  {subtitleSearchOpen ? (
                    <div className="mt-2 rounded-md border border-zinc-200 bg-white p-2 dark:border-zinc-600 dark:bg-zinc-800/80">
                      <div className="flex items-center gap-2">
                        <input
                          value={subtitleQuery}
                          onChange={(e) => setSubtitleQuery(e.target.value)}
                          placeholder={t("watchSubtitleSearchPlaceholder")}
                          className="h-9 flex-1 rounded-md border border-zinc-200 bg-white px-2 text-xs text-zinc-900 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
                        />
                        <div className="shrink-0 px-2 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                          {subtitleSearching ? t("loading") : null}
                        </div>
                      </div>
                      {subtitleResults.length ? (
                        <div className="mt-2 max-h-48 overflow-auto">
                          <ul className="space-y-1">
                            {subtitleResults.map((r) => (
                              <li key={r.fileId} className="flex items-center justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="truncate text-[11px] font-semibold text-zinc-800 dark:text-zinc-100">
                                    {r.title}
                                  </div>
                                  <div className="text-[10px] text-zinc-500 dark:text-zinc-400">
                                    {r.lang.toUpperCase()} · {t("watchSubtitleDownloads").replace("{n}", String(r.downloads))}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  disabled={subtitleSearching}
                                  onClick={() => void importSubtitleByFileId(r.fileId, "draft")}
                                  className="shrink-0 rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                                >
                                  {t("watchSubtitleUse")}
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                  {subtitleUploading ? (
                    <div className="mt-2">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700">
                        <div
                          className="h-full bg-zinc-900 transition-[width] dark:bg-zinc-100"
                          style={{ width: `${subtitlePct}%` }}
                        />
                      </div>
                      <div className="mt-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                        {t("watchSubtitleUploading").replace("{pct}", String(subtitlePct))}
                      </div>
                    </div>
                  ) : null}
                </div>
                <div className="mt-4 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={cloudSaving}
                    onClick={() => setCloudDraft(null)}
                    className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                  >
                    {t("watchPlaylistCancel")}
                  </button>
                  <button
                    type="button"
                    disabled={cloudSaving}
                    onClick={saveCloudClip}
                    className="rounded-md bg-zinc-900 px-3 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                  >
                    {t("watchPlaylistSave")}
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          ) : null}

          <div className="flex min-h-0 flex-1 flex-col gap-2 lg:flex-row lg:items-stretch lg:gap-3">
            <div className="flex min-h-0 min-w-0 flex-1 flex-col lg:min-w-0">
              <div
                ref={videoStageRef}
                className={`watch-party-video-stage relative flex min-h-0 flex-1 flex-col overflow-visible rounded-lg border border-zinc-200/80 bg-zinc-950 shadow-none ${
                  fileDropActive
                    ? "ring-2 ring-zinc-500 ring-offset-1 ring-offset-[#f9fafb]"
                    : ""
                }`}
              >
                <div className="pointer-events-none absolute right-2 top-2 z-20 sm:right-3 sm:top-3">
                  <div className="pointer-events-auto">
                    <StartAudio
                      label={t("meetsStartAudioLabel")}
                      className={START_AUDIO_BTN_CLASS}
                    />
                  </div>
                </div>

                <div className="watch-party-video-area relative min-h-0 min-w-0 flex-1 overflow-hidden rounded-t-lg">
                  {showEmptyStage ? (
                    <div
                      className="pointer-events-none absolute inset-0 z-[1] flex flex-col items-center justify-center gap-2 rounded-[inherit] bg-zinc-950/95 px-6 text-center"
                      aria-hidden
                    >
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/5 ring-1 ring-white/10">
                        <Film
                          className="h-7 w-7 text-zinc-400"
                          strokeWidth={1.75}
                        />
                      </div>
                      <p className="text-sm font-semibold text-zinc-100">
                        {t("watchEmptyStageTitle")}
                      </p>
                      <p className="max-w-xs text-xs leading-relaxed text-zinc-400">
                        {t("watchEmptyStageHint")}
                      </p>
                    </div>
                  ) : null}
                  {!showEmptyStage ? (
                    <div
                      className={`watch-party-video-frame absolute inset-0 watch-party-video-fit-${videoFit}`}
                    >
                      <div
                        ref={ytHostRef}
                        className={`watch-party-yt-host absolute inset-0 z-0 ${youtubeId ? "" : "hidden"}`}
                        aria-hidden={!youtubeId}
                      />
                      {youtubeId && !ytReady ? (
                        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-black/80 px-4 text-center text-xs text-zinc-300 sm:text-sm">
                          {t("watchYoutubeLoading")}
                        </div>
                      ) : null}
                      {objectUrl &&
                      !youtubeId &&
                      fileVideoLoadState === "loading" &&
                      durationSafe <= 0 ? (
                        <div className="watch-party-media-status pointer-events-none">
                          <Film className="h-10 w-10 animate-pulse text-zinc-400" strokeWidth={1.5} aria-hidden />
                          <p className="text-sm font-medium text-zinc-200">{t("watchFileLoading")}</p>
                        </div>
                      ) : null}
                      {objectUrl &&
                      !youtubeId &&
                      hlsPackaging &&
                      playbackKind === "progressive" ? (
                        <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center px-4">
                          <p className="rounded-full bg-black/70 px-3 py-1 text-xs text-zinc-200">
                            {t("watchHlsTranscoding")}
                          </p>
                        </div>
                      ) : null}
                      {objectUrl &&
                      !youtubeId &&
                      fileBuffering &&
                      playing &&
                      fileVideoLoadState !== "error" ? (
                        <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center px-4">
                          <p className="rounded-full bg-black/70 px-3 py-1 text-xs text-zinc-200">
                            {playbackKind === "hls"
                              ? t("watchFileStalled")
                              : t("watchFileStalled")}
                          </p>
                        </div>
                      ) : null}
                      {fileLoadFailed ? (
                        <div className="watch-party-media-error absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-black/90 px-4 text-center">
                          <p className="text-xs text-zinc-300 sm:text-sm">
                            {t("watchFileLoadError")}
                          </p>
                          <button
                            type="button"
                            className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20"
                            onClick={() => {
                              const v = videoRef.current;
                              if (!v) return;
                              setFileVideoLoadState("loading");
                              v.load();
                            }}
                          >
                            <RefreshCw className="mr-1 inline h-3.5 w-3.5" />
                            Retry
                          </button>
                        </div>
                      ) : null}
                      {objectUrl && !youtubeId ? (
                      <>
                      <video
                      key={objectUrl}
                      ref={videoRef}
                      className="watch-party-video-el absolute inset-0 z-[2] h-full w-full"
                      playsInline
                      preload={
                        objectUrl && !objectUrl.startsWith("blob:")
                          ? "auto"
                          : "metadata"
                      }
                      onPlay={() => {
                        setPlaying(true);
                        setFileBuffering(false);
                        clearPartnerPlayGate();
                        onLocalInteraction();
                      }}
                      onPause={() => {
                        setPlaying(false);
                        onLocalInteraction();
                      }}
                      onSeeked={(e) => {
                        syncSubtitleOverlay(e.currentTarget.currentTime);
                        onSeeked();
                      }}
                      onLoadedMetadata={(e) => {
                        const v = e.currentTarget;
                        setDuration(v.duration);
                        setUiTime(v.currentTime);
                        syncSubtitleOverlay(v.currentTime);
                        setVolume(v.volume);
                        setPlaying(!v.paused);
                        markVideoPlayable(v);
                        const pending = pendingFileSyncRef.current;
                        if (pending) {
                          pendingFileSyncRef.current = null;
                          applyingRemote.current = true;
                          try {
                            applyRemoteVideoState(
                              v,
                              pending.currentTime,
                              pending.playing,
                              pending.playing ? notifyRemotePlayBlocked : undefined,
                            );
                          } finally {
                            window.requestAnimationFrame(() => {
                              applyingRemote.current = false;
                            });
                          }
                        }
                        applyPendingHlsRestore(v);
                      }}
                      onLoadedData={(e) => {
                        markVideoPlayable(e.currentTarget);
                        applyPendingHlsRestore(e.currentTarget);
                      }}
                      onCanPlay={(e) => {
                        markVideoPlayable(e.currentTarget);
                        setFileBuffering(false);
                        applyPendingHlsRestore(e.currentTarget);
                      }}
                      onPlaying={(e) => {
                        markVideoPlayable(e.currentTarget);
                        setFileBuffering(false);
                      }}
                      onError={(e) => {
                        const v = e.currentTarget;
                        const code = v.error?.code;
                        if (code === MediaError.MEDIA_ERR_ABORTED) {
                          return;
                        }
                        if (v.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && !v.paused) {
                          return;
                        }
                        setFileVideoLoadState("error");
                        toast.error(t("watchFileLoadError"), { autoClose: 10_000 });
                      }}
                      onTimeUpdate={(e) => {
                        if (scrubbingRef.current) {
                          return;
                        }
                        const t = e.currentTarget.currentTime;
                        scheduleVideoUiTime(t);
                        syncSubtitleOverlay(t);
                      }}
                      onVolumeChange={(e) => {
                        setVolume(e.currentTarget.volume);
                      }}
                      onEnded={() => {
                        setPlaying(false);
                        onLocalInteraction();
                      }}
                    />
                      </>
                      ) : null}
                      {subtitleUrl ? (
                        <WatchPartySubtitleOverlay
                          subtitleOverlay={subtitleOverlay}
                          subtitleUrl={subtitleUrl}
                          subtitleStyle={subtitleStyle}
                          subtitleFontPx={subtitleFontPx}
                          hoverHideHint={t("watchSubtitleHoverHideHint")}
                        />
                      ) : null}
                      {hasMedia && !fileLoadFailed ? (
                        <button
                          type="button"
                          className="watch-party-video-tap-layer"
                          aria-label={playing ? t("watchPlayerPause") : t("watchPlayerPlay")}
                          onClick={onVideoAreaTap}
                          onDoubleClick={onVideoAreaDoubleTap}
                        />
                      ) : null}
                    </div>
                  ) : null}
                </div>

                <div className="watch-party-controls-dock relative z-30 flex w-full shrink-0 flex-col justify-end overflow-visible rounded-b-lg">
                  <div
                    className="watch-party-controls flex flex-col gap-2 border-t border-zinc-800/90 bg-zinc-950/95 px-3 py-2 backdrop-blur-md"
                    style={{
                      paddingBottom:
                        "max(0.5rem, env(safe-area-inset-bottom, 0.5rem))",
                    }}
                  >
                  {/* Seek bar row */}
                  <div className="watch-party-seek-row">
                    <span className="tabular-nums text-[10px] text-zinc-400 shrink-0 w-10 text-right">
                      {formatWatchTime(displayTime)}
                    </span>
                    <WatchSeekBar
                      duration={durationSafe}
                      displayTime={displayTime}
                      disabled={!hasMedia || durationSafe <= 0}
                      seekLabel={t("watchPlayerSeek")}
                      formatTime={formatWatchTime}
                      youtubeId={youtubeId}
                      videoSrc={objectUrl && !youtubeId ? objectUrl : null}
                      onPointerDownScrub={handleSeekScrubStart}
                      onScrubChange={handleSeekScrubChange}
                      onScrubEnd={handleSeekScrubEnd}
                    />
                    <span className="tabular-nums text-[10px] leading-none text-zinc-400 shrink-0 w-10 text-left">
                      {formatWatchTime(durationSafe)}
                    </span>
                  </div>

                  {/* Buttons row */}
                  <div className="watch-party-transport-row">
                    {/* Rewind */}
                    <button
                      type="button"
                      disabled={!hasMedia}
                      onClick={() => skipSeconds(-WATCH_SKIP_SECONDS)}
                      aria-label={t("watchSkipBack10")}
                      title={t("watchSkipBack10")}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700 disabled:opacity-40 transition-colors "
                    >
                      <Rewind className="h-4 w-4 " />
                    </button>

                    {/* Play / Pause */}
                    <button
                      type="button"
                      disabled={!hasMedia}
                      onClick={togglePlay}
                      aria-label={playing ? t("watchPlayerPause") : t("watchPlayerPlay")}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700 disabled:opacity-40 transition-colors "
                    >
                      {playing ? <Pause className="h-4 w-4 " /> : <Play className="h-4 w-4 " />}
                    </button>

                    {/* Forward */}
                    <button
                      type="button"
                      disabled={!hasMedia}
                      onClick={() => skipSeconds(WATCH_SKIP_SECONDS)}
                      aria-label={t("watchSkipForward10")}
                      title={t("watchSkipForward10")}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700 disabled:opacity-40 transition-colors "
                    >
                      <FastForward className="h-4 w-4 " />
                    </button>

                    {/* Mute / Volume */}
                    <button
                      type="button"
                      onClick={toggleMute}
                      aria-label={muted || volume === 0 ? t("watchPlayerUnmute") : t("watchPlayerMute")}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700 transition-colors "
                    >
                      {muted || volume === 0 ? <VolumeX className="h-4 w-4 " /> : <Volume2 className="h-4 w-4 " />}
                    </button>
                    <input
                      type="range"
                      aria-label={t("watchPlayerVolume")}
                      disabled={!hasMedia}
                      min={0}
                      max={1}
                      step={0.02}
                      value={muted ? 0 : volume}
                      onChange={(e) => {
                        const x = Number(e.target.value);
                        setVolume(x);
                        setMuted(x === 0);
                        if (youtubeId && ytPlayerRef.current) {
                          try { ytPlayerRef.current.setVolume(Math.round(x * 100)); } catch { /* ignore */ }
                        } else {
                          const v = videoRef.current;
                          if (v?.src) { v.volume = x; v.muted = x === 0; }
                        }
                      }}
                      className="watch-party-range watch-party-range--volume w-14 min-w-0 shrink-0 sm:w-16"
                    />

                    {/* Spacer */}
                    <div className="flex-1" />

                    {/* Fill / fit toggle */}
                    <button
                      type="button"
                      disabled={!hasMedia}
                      onClick={() =>
                        setVideoFitMode(videoFit === "cover" ? "contain" : "cover")
                      }
                      aria-pressed={videoFit === "cover"}
                      aria-label={
                        videoFit === "cover"
                          ? t("watchVideoFitCover")
                          : t("watchVideoFitContain")
                      }
                      title={
                        videoFit === "cover"
                          ? t("watchVideoFitCover")
                          : t("watchVideoFitContain")
                      }
                      className={`inline-flex h-8 min-w-8 items-center justify-center rounded-lg border px-1.5 text-[10px] font-bold transition-colors disabled:opacity-40 ${
                        videoFit === "cover"
                          ? "border-amber-400/80 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                          : "border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                      }`}
                    >
                      {videoFit === "cover"
                        ? t("watchVideoFitCoverShort")
                        : t("watchVideoFitContainShort")}
                    </button>

                    {/* Sync now */}
                    <button
                      type="button"
                      disabled={!connected}
                      onClick={() => { void publishRequest(); }}
                      aria-label={t("watchSyncNowTooltip")}
                      title={t("watchSyncNowTooltip")}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700 disabled:opacity-40 transition-colors sm:h-7 sm:w-auto sm:gap-1 sm:px-2"
                    >
                      <RefreshCw className="h-4 w-4 " />
                      <span className="hidden text-[10px] font-medium sm:inline">
                        {t("watchTogetherSyncNow")}
                      </span>
                    </button>

                    {/* CC (YouTube only) */}
                    {youtubeId && (
                      <button
                        type="button"
                        onClick={toggleCc}
                        disabled={!ytReady}
                        aria-pressed={ccEnabled}
                        aria-label={
                          ccEnabled ? t("watchSubtitlesCcOn") : t("watchSubtitlesCcOff")
                        }
                        title={t("watchSubtitlesCc")}
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors disabled:opacity-40 sm:h-7 sm:px-2 sm:w-auto ${
                          ccEnabled
                            ? "border-white bg-white text-zinc-900"
                            : "border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700"
                        }`}
                      >
                        <Subtitles className="h-4 w-4 " />
                      </button>
                    )}

                    {/* Subtitle management (file video only) */}
                    {!youtubeId && (
                      <div ref={subtitleMenuRef} className="relative">
                        <input
                          ref={standaloneSubInputRef}
                          type="file"
                          accept=".srt,.vtt,text/vtt"
                          className="sr-only"
                          onChange={onStandaloneSubtitleChange}
                        />
                        <button
                          type="button"
                          onClick={() => setShowSubtitleMenu((v) => !v)}
                          aria-expanded={showSubtitleMenu}
                          aria-haspopup="dialog"
                          aria-label={t("watchSubtitleTrackMenu")}
                          title={t("watchSubtitleTrackMenu")}
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors sm:h-7 sm:px-2 sm:w-auto ${
                            subtitleUrl
                              ? "border-amber-400 bg-amber-500/20 text-amber-300 hover:bg-amber-500/30"
                              : "border-zinc-700 bg-zinc-800 text-zinc-400 hover:bg-zinc-700 hover:text-zinc-100"
                          }`}
                        >
                          <Subtitles className="h-4 w-4 " />
                        </button>

                        {showSubtitleMenu && (
                          <div
                            className="absolute bottom-10 right-0 z-40 flex max-h-[min(70vh,28rem)] w-72 flex-col overflow-hidden rounded-xl border border-zinc-700 bg-zinc-900 shadow-2xl"
                            role="dialog"
                            aria-label={t("watchSubtitleMenuTitle")}
                          >
                            <div className="flex items-center justify-between border-b border-zinc-700 px-3 py-2">
                              <span className="text-[11px] font-semibold text-zinc-300">{t("watchSubtitleMenuTitle")}</span>
                              <button
                                type="button"
                                onClick={() => setShowSubtitleMenu(false)}
                                aria-label={t("watchSubtitleCloseMenu")}
                                className="rounded p-0.5 text-zinc-500 hover:text-zinc-300"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            <div className="min-h-0 flex-1 overflow-y-auto">
                            {/* Online search */}
                            <div className="border-b border-zinc-700 px-3 py-2.5">
                              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
                                {t("watchSubtitleSearch")}
                              </p>
                              <div className="flex items-center gap-2">
                                <input
                                  value={subtitleQuery}
                                  onChange={(e) => setSubtitleQuery(e.target.value)}
                                  placeholder={t("watchSubtitleSearchPlaceholder")}
                                  className="h-8 min-w-0 flex-1 rounded-md border border-zinc-600 bg-zinc-800 px-2 text-xs text-zinc-100 placeholder:text-zinc-500"
                                />
                                <button
                                  type="button"
                                  disabled={subtitleSearching || !subtitleQuery.trim()}
                                  onClick={() => void searchSubtitles(subtitleQuery)}
                                  className="shrink-0 rounded-md border border-zinc-600 bg-zinc-800 px-2 py-1 text-[10px] font-semibold text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
                                >
                                  {subtitleSearching ? t("loading") : t("watchSubtitleSearchGo")}
                                </button>
                              </div>
                              {subtitleResults.length > 0 ? (
                                <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto">
                                  {subtitleResults.map((r) => (
                                    <li
                                      key={r.fileId}
                                      className="flex items-center justify-between gap-2 rounded-md px-1 py-0.5 hover:bg-zinc-800/80"
                                    >
                                      <div className="min-w-0 flex-1">
                                        <div className="truncate text-[11px] font-semibold text-zinc-100">
                                          {r.title}
                                        </div>
                                        <div className="text-[10px] text-zinc-500">
                                          {r.lang.toUpperCase()} ·{" "}
                                          {t("watchSubtitleDownloads").replace("{n}", String(r.downloads))}
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        disabled={subtitleSearching}
                                        onClick={() => void importSubtitleByFileId(r.fileId, "playback")}
                                        className="shrink-0 rounded-md border border-zinc-600 bg-zinc-800 px-2 py-0.5 text-[10px] font-semibold text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
                                      >
                                        {t("watchSubtitleUse")}
                                      </button>
                                    </li>
                                  ))}
                                </ul>
                              ) : subtitleSearching ? null : subtitleQuery.trim() ? (
                                <p className="mt-2 text-[10px] text-zinc-500">{t("watchSubtitleSearchEmpty")}</p>
                              ) : null}
                            </div>

                            {/* Size + style */}
                            <div className="border-b border-zinc-700 px-3 py-2.5">
                              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
                                {t("watchSubtitleSizeSection")}
                              </p>
                              <div className="flex flex-wrap gap-1">
                                {(["sm", "md", "lg", "custom"] as const).map((preset) => (
                                  <button
                                    key={preset}
                                    type="button"
                                    onClick={() => patchSubtitleStyle({ size: preset })}
                                    aria-pressed={subtitleStyle.size === preset}
                                    className={`rounded px-2 py-0.5 text-[10px] font-medium transition-colors ${
                                      subtitleStyle.size === preset
                                        ? "bg-white text-zinc-900"
                                        : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                                    }`}
                                  >
                                    {preset === "custom"
                                      ? t("watchSubtitleSizeCustom")
                                      : t(
                                          preset === "sm"
                                            ? "watchSubtitleSizeSm"
                                            : preset === "md"
                                              ? "watchSubtitleSizeMd"
                                              : "watchSubtitleSizeLg",
                                        )}
                                  </button>
                                ))}
                              </div>
                              {subtitleStyle.size === "custom" ? (
                                <div className="mt-2 flex items-center gap-2">
                                  <input
                                    type="range"
                                    min={10}
                                    max={40}
                                    step={1}
                                    value={subtitleStyle.customPx}
                                    onChange={(e) =>
                                      patchSubtitleStyle({ customPx: Number(e.target.value) })
                                    }
                                    className="min-w-0 flex-1 accent-amber-400"
                                    aria-label={t("watchSubtitleSizeCustom")}
                                  />
                                  <span className="w-8 shrink-0 text-right text-[10px] font-mono text-zinc-400">
                                    {subtitleStyle.customPx}px
                                  </span>
                                </div>
                              ) : null}
                              <label className="mt-2 flex items-center justify-between gap-2 text-[10px] text-zinc-400">
                                <span>{t("watchSubtitleBgOpacity")}</span>
                                <input
                                  type="range"
                                  min={0}
                                  max={100}
                                  step={5}
                                  value={subtitleStyle.bgOpacity}
                                  onChange={(e) =>
                                    patchSubtitleStyle({ bgOpacity: Number(e.target.value) })
                                  }
                                  className="w-24 accent-amber-400"
                                  aria-label={t("watchSubtitleBgOpacity")}
                                />
                              </label>
                              <label className="mt-2 flex cursor-pointer items-center gap-2 text-[11px] text-zinc-300">
                                <input
                                  type="checkbox"
                                  checked={subtitleStyle.hoverHide}
                                  onChange={(e) =>
                                    patchSubtitleStyle({ hoverHide: e.target.checked })
                                  }
                                  className="rounded border-zinc-600"
                                />
                                {t("watchSubtitleHoverHide")}
                              </label>
                            </div>

                            {/* Delay control */}
                            <div className="border-b border-zinc-700 px-3 py-2.5">
                              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-zinc-400">{t("watchSubtitleDelaySection")}</p>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => adjustSubtitleDelay(-5)}
                                  className="rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-700"
                                  title={t("watchSubtitleDelayMinus5")}
                                >−5s</button>
                                <button
                                  type="button"
                                  onClick={() => adjustSubtitleDelay(-1)}
                                  className="rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-700"
                                  title={t("watchSubtitleDelayMinus1")}
                                >−1s</button>
                                <span className="min-w-[3.5rem] text-center text-xs font-mono font-semibold text-zinc-100">
                                  {subtitleDelay > 0 ? `+${subtitleDelay.toFixed(1)}` : subtitleDelay.toFixed(1)}s
                                </span>
                                <button
                                  type="button"
                                  onClick={() => adjustSubtitleDelay(1)}
                                  className="rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-700"
                                  title={t("watchSubtitleDelayPlus1")}
                                >+1s</button>
                                <button
                                  type="button"
                                  onClick={() => adjustSubtitleDelay(5)}
                                  className="rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-700"
                                  title={t("watchSubtitleDelayPlus5")}
                                >+5s</button>
                              </div>
                              <div className="mt-2 flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => adjustSubtitleDelay(-0.1)}
                                  aria-label={t("watchSubtitleFineTuneDown")}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded border border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                                >
                                  <Minus className="h-3 w-3" aria-hidden />
                                </button>
                                <input
                                  type="number"
                                  step="0.1"
                                  value={subtitleDelay}
                                  onChange={(ev) => {
                                    const n = parseFloat(ev.target.value);
                                    if (Number.isFinite(n)) setSubtitleDelay(Math.round(n * 10) / 10);
                                  }}
                                  className="h-6 w-20 rounded border border-zinc-600 bg-zinc-800 px-1.5 text-center text-xs font-mono text-zinc-100"
                                />
                                <button
                                  type="button"
                                  onClick={() => adjustSubtitleDelay(0.1)}
                                  aria-label={t("watchSubtitleFineTuneUp")}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded border border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                                >
                                  <Plus className="h-3 w-3" aria-hidden />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setSubtitleDelay(0)}
                                  className="ml-auto rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-400 hover:text-zinc-200"
                                >
                                  {t("watchSubtitleResetDelay")}
                                </button>
                              </div>
                              {!subtitleRawRef.current && subtitleUrl && (
                                <p className="mt-1.5 text-[10px] text-zinc-500">
                                  {t("watchSubtitleDelayPeerSync")}
                                </p>
                              )}
                            </div>

                            {/* Load / remove */}
                            <div className="flex flex-col gap-1 px-2 py-2">
                              <button
                                type="button"
                                onClick={() => standaloneSubInputRef.current?.click()}
                                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] text-zinc-300 hover:bg-zinc-800"
                              >
                                <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                                {subtitleUrl ? t("watchSubtitleLoadDifferent") : t("watchSubtitleLoadSrtVtt")}
                              </button>
                              {subtitleUrl && (
                                <button
                                  type="button"
                                  onClick={removeSubtitle}
                                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] text-red-400 hover:bg-zinc-800"
                                >
                                  <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
                                  {t("watchSubtitleRemove")}
                                </button>
                              )}
                            </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Settings (speed + quality) */}
                    <div ref={settingsMenuRef} className="relative">
                      <button
                        type="button"
                        onClick={() => setShowSettings((v) => !v)}
                        disabled={!hasMedia}
                        aria-expanded={showSettings}
                        aria-haspopup="dialog"
                        aria-label={t("watchPlayerSettings")}
                        title={t("watchPlayerSettings")}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700 disabled:opacity-40 transition-colors "
                      >
                        <Settings className="h-4 w-4 " aria-hidden />
                      </button>

                      {showSettings && (
                        <div
                          className="absolute bottom-9 right-0 z-40 w-52 overflow-hidden rounded-xl border border-zinc-700 bg-zinc-900 shadow-2xl"
                          role="dialog"
                          aria-label={t("watchPlayerSettings")}
                        >
                          {/* Video size */}
                          <div className="border-b border-zinc-700 px-3 py-2">
                            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-400">{t("watchVideoFit")}</p>
                            <div className="flex gap-1">
                              {(["cover", "contain"] as const).map((fit) => (
                                <button
                                  key={fit}
                                  type="button"
                                  onClick={() => setVideoFitMode(fit)}
                                  aria-pressed={videoFit === fit}
                                  className={`flex-1 rounded px-2 py-1 text-[10px] font-medium transition-colors ${
                                    videoFit === fit
                                      ? "bg-white text-zinc-900"
                                      : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                                  }`}
                                >
                                  {fit === "cover" ? t("watchVideoFitCover") : t("watchVideoFitContain")}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Speed */}
                          <div className="border-b border-zinc-700 px-3 py-2">
                            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-400">{t("watchPlaybackSpeed")}</p>
                            <div className="flex flex-wrap gap-1">
                              {SPEED_OPTIONS.map((r) => (
                                <button
                                  key={r}
                                  type="button"
                                  onClick={() => handleSpeedChange(r)}
                                  aria-pressed={speed === r}
                                  className={`rounded px-2 py-0.5 text-[10px] font-medium transition-colors ${
                                    speed === r
                                      ? "bg-white text-zinc-900"
                                      : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                                  }`}
                                >
                                  {r === 1 ? t("watchSpeedNormal") : `${r}×`}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Quality */}
                          {youtubeId && (
                            <div className="px-3 py-2">
                              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-400">{t("watchPlaybackQuality")}</p>
                              <div className="flex flex-col gap-0.5">
                                {WATCH_QUALITY_ROWS.map(({ key: q, labelKey }) => {
                                  const available = availableQualities.length === 0 || availableQualities.includes(q) || q === "auto";
                                  const selected =
                                    quality === q || (q === "auto" && quality === "default");
                                  return (
                                    <button
                                      key={q}
                                      type="button"
                                      onClick={() => handleQualityChange(q === "auto" ? "default" : q)}
                                      disabled={!available}
                                      aria-pressed={selected}
                                      className={`flex items-center justify-between rounded px-2 py-1 text-[11px] transition-colors ${
                                        selected
                                          ? "bg-white font-medium text-zinc-900"
                                          : available
                                            ? "text-zinc-300 hover:bg-zinc-800"
                                            : "cursor-not-allowed text-zinc-600 opacity-50"
                                      }`}
                                    >
                                      <span>{t(labelKey)}</span>
                                      {selected && <span className="text-[9px] opacity-60">✓</span>}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Fullscreen */}
                    <button
                      type="button"
                      disabled={!hasMedia}
                      onClick={toggleStageFullscreen}
                      aria-label={stageFullscreen ? t("watchExitFullscreen") : t("watchPlayerFullscreen")}
                      title={stageFullscreen ? t("watchExitFullscreen") : t("watchPlayerFullscreen")}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700 disabled:opacity-40 transition-colors "
                    >
                      {stageFullscreen ? <Minimize2 className="h-4 w-4 " /> : <Maximize2 className="h-4 w-4 " />}
                    </button>
                  </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Desktop chat toggle + panel */}
            {desktopChatOpen ? (
              <WatchPartySidePanel
                roomDisplayName={roomDisplayName}
                subtitleCues={subtitleCues}
                hasSubtitleSource={Boolean(subtitleUrl)}
                currentTime={displayTime}
                mediaKey={watchMediaKey}
                activeTab={sidePanelTab}
                onTabChange={setSidePanelTab}
                unreadChatCount={unreadChatCount}
                className={WATCH_CHAT_DESKTOP}
                onToggle={() => setDesktopChatOpen(false)}
              />
            ) : (
              <button
                type="button"
                onClick={() => setDesktopChatOpen(true)}
                className="relative hidden lg:inline-flex self-start shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50 transition-colors shadow-sm"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Panel
                {unreadChatCount > 0 ? (
                  <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-0.5 text-[9px] font-bold leading-none text-white ring-2 ring-white">
                    {unreadChatCount > 9 ? "9+" : unreadChatCount}
                  </span>
                ) : null}
              </button>
            )}
          </div>
        </div>
      </div>

      {chatOpen && typeof document !== "undefined"
        ? createPortal(
          <div className="fixed inset-0 z-[200] flex justify-end bg-zinc-900/40 backdrop-blur-[2px] lg:hidden">
            <button
              type="button"
              className="absolute inset-0 cursor-default"
              aria-label={t("meetsToggleChatHide")}
              onClick={() => setChatOpen(false)}
            />
            <div
              className={MOBILE_CHAT_DRAWER}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-label={t("meetsChatTitle")}
            >
              <WatchPartySidePanel
                roomDisplayName={roomDisplayName}
                subtitleCues={subtitleCues}
                hasSubtitleSource={Boolean(subtitleUrl)}
                currentTime={displayTime}
                mediaKey={watchMediaKey}
                activeTab={sidePanelTab}
                onTabChange={setSidePanelTab}
                unreadChatCount={unreadChatCount}
                fillHeight
                className="rounded-none border-0"
                onToggle={() => setChatOpen(false)}
              />
            </div>
          </div>,
          document.body,
        )
        : null}
    </div>
  );
}
