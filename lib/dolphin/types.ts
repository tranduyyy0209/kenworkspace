import {
  BROWSER_VERSIONS,
  PLATFORMS,
  PROXY_TYPES,
} from "@/lib/dolphin/constants";

export type DolphinPlatform = (typeof PLATFORMS)[number];
export type DolphinBrowserVersion = (typeof BROWSER_VERSIONS)[number];
export type ProxyType = (typeof PROXY_TYPES)[number];

export type ParsedProxy = {
  raw: string;
  type: ProxyType;
  host: string;
  port: number;
  user: string;
  pass: string;
};

export type ProxyValidation =
  | { ok: true; proxy: ParsedProxy }
  | { ok: false; reason: string };

export type ProxyParseError = {
  line: number;
  raw: string;
  reason: string;
};

export type NameParseError = {
  line: number;
  raw: string;
  reason: string;
};

export type UrlParseError = {
  line: number;
  raw: string;
  reason: string;
};

export type ProfilePair = {
  name: string;
  /** ISP proxy — Dolphin profile, Preply, and Gmail share one line. */
  proxy: ParsedProxy | null;
  notes?: string;
  preplyRefLink?: string;
};

export type Validation = { ok: true } | { ok: false; reason: string };

export type WebglFingerprint = Record<string, unknown>;
export type UserAgentFingerprint = { useragent: string } & Record<
  string,
  unknown
>;

export type DolphinFingerprintBundle = {
  useragent: string;
  webgl: WebglFingerprint;
};

export type DolphinWebglInfo = {
  mode: "manual";
  vendor: string;
  renderer: string;
  webgl2Maximum?: string;
};

export type DolphinWebrtc =
  | { mode: "altered"; ipAddress?: null }
  | { mode: "real" }
  | { mode: "manual" }
  | { mode: "off" }
  | { mode: "udpDisabled" };
export type DolphinCanvas =
  | { mode: "real" }
  | { mode: "noise"; noise?: [number, number] };
export type DolphinWebgl =
  | { mode: "real" }
  | { mode: "noise"; noise?: [number, number] };
export type DolphinClientRect = { mode: "real" } | { mode: "noise" };
export type DolphinScreen =
  | { mode: "real"; resolution: null }
  | { mode: "manual"; resolution: string };
export type DolphinMediaDevices =
  | {
      mode: "real";
      audioInputs: null;
      videoInputs: null;
      audioOutputs: null;
    }
  | {
      mode: "noise";
      audioInputs: null;
      videoInputs: null;
      audioOutputs: null;
    };
export type DolphinAudio = { mode: "real" } | { mode: "noise" };
export type DolphinMacAddress =
  | { mode: "off"; value: null }
  | { mode: "manual"; value: string };
export type DolphinDeviceName =
  | { mode: "off"; value: null; valueNew: null }
  | { mode: "manual"; value: string; valueNew: string };
export type DolphinAutoField<T> = { mode: "auto"; value: T | null };
export type DolphinManualField<T> = { mode: "manual"; value: T };

export type DolphinGeolocationManual = {
  mode: "manual";
  latitude: number;
  longitude: number;
  accuracy: number;
};

export type DolphinGeolocation =
  | DolphinGeolocationManual
  | { mode: "auto"; latitude?: number | null; longitude?: number | null; accuracy?: number | null };

export type DolphinProxyPayload = {
  name: string;
  type: ProxyType;
  host: string;
  port: string;
  login: string;
  password: string;
};

export type DolphinProfileCloudCompanionFields = {
  clientRect: DolphinClientRect;
  screen: DolphinScreen;
  ports: { mode: "protect"; blacklist: string };
  mediaDevices: DolphinMediaDevices;
  audio: DolphinAudio;
  fontsMode: "auto" | "manual";
  macAddress: DolphinMacAddress;
  deviceName: DolphinDeviceName;
  args: [];
};

export type DolphinProfileNotesColor =
  | "blue"
  | "green"
  | "purple"
  | "red"
  | "orange"
  | "gray";

export type DolphinCreateProfilePayload = {
  name: string;
  platform: DolphinPlatform;
  browserType: "anty";
  useragent: { mode: "manual"; value: string };
  webrtc: DolphinWebrtc;
  canvas: DolphinCanvas;
  webgl: DolphinWebgl;
  webglInfo: DolphinWebglInfo;
  timezone?: DolphinAutoField<string> | DolphinManualField<string>;
  geolocation?: DolphinGeolocation;
  locale?: DolphinAutoField<string> | DolphinManualField<string>;
  cpu?: DolphinManualField<number>;
  memory?: DolphinManualField<number>;
  doNotTrack?: boolean;
  osVersion?: string;
  proxy: DolphinProxyPayload;
  tags?: string[];
  mainWebsite?: string;
  notes?: { content: string; color: string; style: string };
} & Partial<DolphinProfileCloudCompanionFields>;

export type DolphinCreateProfileResponse = {
  data?: { id?: number | string };
  browserProfileId?: number | string;
  id?: number | string;
} & Record<string, unknown>;

export type CreateResultSuccess = {
  ok: true;
  name: string;
  profileId: string;
  proxy: { type: ProxyType; host: string; port: number };
};

export type CreateResultFailure = {
  ok: false;
  name: string;
  proxy: { type: ProxyType; host: string; port: number } | null;
  reason: string;
};

export type CreateResult = CreateResultSuccess | CreateResultFailure;

export type LoginResultSuccess = {
  ok: true;
  name: string;
  profileId: string;
  email: string;
};

export type LoginResultFailure = {
  ok: false;
  name: string;
  profileId: string;
  reason: string;
};

export type LoginResult = LoginResultSuccess | LoginResultFailure;

export type TutorPrepLogEntry = {
  kind: "tutor_prep";
  ok: boolean;
  profileId: string;
  madeVisible?: boolean;
  heartSaved?: boolean;
  reason?: string;
};

export type LogEntry =
  | TutorPrepLogEntry
  | ({ kind: "create" } & CreateResult)
  | ({ kind: "login" } & LoginResult);

import type { DolphinProfileGeoChoice } from "@/lib/dolphin/profile-timezone";

export type NotesMailProvider = "gmail" | "hotmail";

export type BulkCreateFormValues = {
  useExistingProfiles: boolean;
  namePrefix: string;
  startIndex: number;
  tag: string;
  proxiesText: string;
  profileNamesText: string;
  notesText: string;
  /** Gmail vs Hotmail/Outlook — controls post-Preply mail flow. */
  notesMailProvider: NotesMailProvider;
  /** Dolphin timezone + geolocation bundle for new profiles. */
  profileGeoRegion: DolphinProfileGeoChoice;
  preplyRefLinksText: string;
  /** Empty = auto-rotate unique Preply tutors; otherwise fixed Dolphin tutor profile. */
  selectedTutorProfileId: string;
  /** datetime-local value for the lesson start (shared with open-profile panel below). */
  lessonStartInput: string;
  /** Selected Farm profile ID (auto-derives studentProfileId + profileNamesText). */
  selectedFarmProfileId: string;
  /** Dolphin profile ID for the student (Buff) account. */
  studentProfileId: string;
  /** datetime-local: when catalog save+message is sent. */
  studentCatalogSendInput: string;
  /** datetime-local: when student reply-to-tutor message is sent. */
  studentSendInput: string;
  /** Preply checkout: credit/debit card number (all Buff profiles share one card). */
  cardNumber: string;
  /** Preply checkout: card expiry date MM/YY. */
  cardExpiryDate: string;
  /** Preply checkout: card CVV/CVC. */
  cardCvv: string;
  /** After paying first trial (main tutor), auto-book a second trial from catalog (price_lowest). */
  bookSecondTrialFromCatalog: boolean;
};

export type DolphinFetchError =
  | { kind: "network"; message: string }
  | { kind: "auth"; status: 401 | 403; message: string }
  | { kind: "rate_limit"; retryAfterMs: number; message: string }
  | { kind: "validation"; status: number; message: string }
  | { kind: "server"; status: number; message: string }
  | { kind: "aborted"; message: string };
