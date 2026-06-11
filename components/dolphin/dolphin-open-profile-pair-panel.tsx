"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-toastify";
import { Loader2 } from "lucide-react";
import { authFetch } from "@/lib/auth-context";
import { useI18n } from "@/components/i18n-provider";
import type { TranslationKey } from "@/lib/i18n";
import {
  SUBJECT_LABELS,
  SUBJECT_VALUES,
  type Subject,
} from "@/lib/preply-chat-scenario";
import {
  DolphinProfileIdSelect,
  type DolphinProfileOption,
} from "@/components/dolphin/dolphin-profile-id-select";
import { DatetimeLocal30Input } from "@/components/dolphin/datetime-local-30-input";
import {
  PreplyInLessonThreadPreview,
  PreplyPretrialPairPreview,
  type LessonLengthMode,
} from "@/components/preply-chat-pairs";
import type { TutorVoiceGender } from "@/lib/preply-lesson-voice-config";
import {
  defaultPretrialLessonStartLocal,
  formatDatetimeLocalValueExact,
  isPretrialSendPlanFeasible,
  isPretrialThreePhasePlanFeasible,
  parseDatetimeLocalInput,
  rollLessonProfileOpenPlan,
  rollPretrialThreePhaseOpenTimes,
  rollImminentThreePhaseOpenTimes,
  snapDatetimeLocalTo30,
} from "@/lib/dolphin/pretrial-send-schedule";
import {
  defaultPretrialNearNowOpenLocals,
  dolphinScheduleTimeZoneLabel,
  getDolphinScheduleTimeZone,
} from "@/lib/dolphin/dolphin-schedule-time";
import {
  PREPLY_HELLO_AUTOMATION_MAX_CHARS,
  normalizeMessageForPreplyComposer,
} from "@/lib/dolphin/preply-hello-composer-shared";
import { randomChance, randomPauseMs } from "@/lib/dolphin/human-random";
import { schedulePreplyInLessonTimeline } from "@/lib/dolphin/preply-in-lesson-client-schedule";
import {
  openPreplyLoginTab,
  submitPreplyLogin,
} from "@/lib/dolphin/preply-login-client";
import {
  clearCachedDolphinWsEndpoint,
  readCachedDolphinWsEndpoint,
  writeCachedDolphinWsEndpoint,
} from "@/lib/dolphin/dolphin-ws-session-cache";

let lastPanelToast = { msg: "", at: 0 };

function panelToastError(msg: string): void {
  const text = msg.trim();
  if (!text) return;
  const now = Date.now();
  if (text === lastPanelToast.msg && now - lastPanelToast.at < 6_000) return;
  lastPanelToast = { msg: text, at: now };
  toast.error(text);
}

function panelToastInfo(msg: string): void {
  const text = msg.trim();
  if (!text) return;
  toast.info(text);
}
import type { Locale } from "@/lib/i18n";
import { DOLPHIN_INPUT_CLASS, Field } from "@/components/dolphin/shared/field";
import type { BulkRunState } from "@/components/dolphin/bulk-create-form";
import type { DolphinState } from "@/lib/dolphin/context";
import { useDolphin } from "@/lib/dolphin/context";
import { isLocalMacAudioClientHost } from "@/lib/local-mac-audio-access";

/** Short labels for the subject dropdown (aligned with chat pairs page). */
const SUBJECT_DROPDOWN_LABELS: Partial<Record<Subject, string>> = {
  english_general: "English — general",
  english_exam: "English — exam prep (IELTS / TOEFL)",
  vietnamese: "Vietnamese",
  math: "Math",
  accounting: "Accounting (financial, managerial, bookkeeping)",
  art_music: "Art / Music",
  computer_science: "Computer Science",
};

type PretrialPair = { teacher: string; student: string; catalog: string };

type InLessonMessage = {
  role: "teacher" | "student";
  text: string;
  atSec?: number;
};

type InLessonThread = {
  messages: InLessonMessage[];
  durationSec: number;
};

function splitInLessonBubbles(
  thread: InLessonThread,
  role: "teacher" | "student",
): { atSec: number; text: string }[] {
  return thread.messages
    .filter((m) => m.role === role)
    .map((m) => ({
      atSec: typeof m.atSec === "number" ? m.atSec : 0,
      text: m.text,
    }));
}

/** Client-side backup dedupe (server registry is authoritative across accounts). */
const MAX_HASH_RING = 500;

/** Per-run typing sim flags (high entropy; avoids identical API payloads). */
function samplePreplyHelloTyping(): { typoSim: boolean; pasteSim: boolean } {
  return {
    typoSim: true,
    pasteSim: randomChance(0.55, 0.88),
  };
}

/** localStorage namespace so two panels on one page do not clobber each other. */
export type DolphinProfilePanelKeys = {
  ringKey: string;
  catalogRingKey: string;
  armedKey: string;
  formKey: string;
};

/** Same keys as the original single-panel build (resume / dedupe carry over). */
export const DOLPHIN_OPEN_PROFILE_LEGACY_KEYS: DolphinProfilePanelKeys = {
  ringKey: "kfc-preply-pretrial-hash-ring-v1",
  catalogRingKey: "kfc-preply-catalog-hash-ring-v1",
  armedKey: "kfc-dolphin-open-profile-armed-v1",
  formKey: "kfc-dolphin-open-profile-form-v1",
};

export function dolphinProfilePanelKeys(
  suffix: string,
): DolphinProfilePanelKeys {
  return {
    ringKey: `kfc-preply-pretrial-hash-ring-${suffix}`,
    catalogRingKey: `kfc-preply-catalog-hash-ring-${suffix}`,
    armedKey: `kfc-dolphin-open-profile-armed-${suffix}`,
    formKey: `kfc-dolphin-open-profile-form-${suffix}`,
  };
}

type FormDraftV1 = {
  v: 1;
  tutorProfileId: string;
  studentProfileId: string;
  lessonStartInput: string;
  subject: Subject;
  lessonLength: LessonLengthMode;
  tutorVoiceGender: TutorVoiceGender;
  tutorSendInput: string;
  /** Phase 1: student catalog save + outreach. */
  studentCatalogSendInput: string;
  /** Phase 3: student Messages → first inbox (tutor). */
  studentSendInput: string;
  /** Dolphin profile already running — do not relaunch on Start. */
  assumeProfileOpen?: boolean;
};

function parseStoredLessonLength(raw: unknown): LessonLengthMode | null {
  if (raw === "trial_25" || raw === "session_50" || raw === "session_110") {
    return raw;
  }
  return null;
}

function parseStoredTutorVoiceGender(raw: unknown): TutorVoiceGender {
  return raw === "female" ? "female" : "male";
}

function parseStoredSubject(raw: unknown): Subject | null {
  if (
    typeof raw === "string" &&
    (SUBJECT_VALUES as readonly string[]).includes(raw)
  ) {
    return raw as Subject;
  }
  return null;
}

function loadFormDraft(formKey: string): FormDraftV1 | null {
  try {
    const raw = localStorage.getItem(formKey);
    if (!raw) return null;
    const o = JSON.parse(raw) as Partial<FormDraftV1>;
    if (o.v !== 1) return null;
    const subject = parseStoredSubject(o.subject);
    if (!subject) return null;
    const lessonLength =
      parseStoredLessonLength(o.lessonLength) ?? "session_50";
    return {
      v: 1,
      tutorProfileId:
        typeof o.tutorProfileId === "string" ? o.tutorProfileId : "",
      studentProfileId:
        typeof o.studentProfileId === "string" ? o.studentProfileId : "",
      lessonStartInput:
        typeof o.lessonStartInput === "string" ? o.lessonStartInput : "",
      subject,
      lessonLength,
      tutorVoiceGender: parseStoredTutorVoiceGender(o.tutorVoiceGender),
      tutorSendInput:
        typeof o.tutorSendInput === "string" ? o.tutorSendInput : "",
      studentCatalogSendInput:
        typeof o.studentCatalogSendInput === "string"
          ? o.studentCatalogSendInput
          : typeof o.studentSendInput === "string"
            ? ""
            : "",
      studentSendInput:
        typeof o.studentSendInput === "string" ? o.studentSendInput : "",
      assumeProfileOpen:
        typeof o.assumeProfileOpen === "boolean" ? o.assumeProfileOpen : true,
    };
  } catch {
    return null;
  }
}

function saveFormDraft(formKey: string, draft: FormDraftV1): void {
  try {
    localStorage.setItem(formKey, JSON.stringify(draft));
  } catch {
    /* ignore quota */
  }
}

function initialFormFields(
  formKey: string,
  scheduleSlotOffsetMs: number,
): FormDraftV1 {
  const draft = loadFormDraft(formKey);
  const defaultLesson = defaultPretrialLessonStartLocal(scheduleSlotOffsetMs);
  const nearNow = defaultPretrialNearNowOpenLocals(Date.now() + scheduleSlotOffsetMs);
  const defaultTutor =
    draft?.tutorSendInput?.trim() || nearNow.tutorAt;
  const defaultStudent =
    draft?.studentSendInput?.trim() || nearNow.studentAt;
  const defaultCatalogResolved =
    draft?.studentCatalogSendInput?.trim() || nearNow.studentCatalogAt;

  return {
    v: 1,
    tutorProfileId: draft?.tutorProfileId ?? "",
    studentProfileId: draft?.studentProfileId ?? "",
    lessonStartInput: draft?.lessonStartInput?.trim() || defaultLesson,
    subject: draft?.subject ?? "english_general",
    lessonLength: draft?.lessonLength ?? "session_50",
    tutorVoiceGender: draft?.tutorVoiceGender ?? "male",
    tutorSendInput: defaultTutor,
    studentCatalogSendInput: defaultCatalogResolved,
    studentSendInput: defaultStudent,
    assumeProfileOpen: draft?.assumeProfileOpen ?? true,
  };
}

function loadHashRingKeys(ringKey: string): string[] {
  try {
    const raw = localStorage.getItem(ringKey);
    if (!raw) return [];
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((x): x is string => typeof x === "string" && x.length < 49)
      .slice(-MAX_HASH_RING);
  } catch {
    return [];
  }
}

function pushHashToRingKeys(ringKey: string, hash: string) {
  try {
    const prev = loadHashRingKeys(ringKey).filter((h) => h !== hash);
    prev.push(hash);
    localStorage.setItem(ringKey, JSON.stringify(prev.slice(-MAX_HASH_RING)));
  } catch {
    /* ignore */
  }
}

type ArmedV1 = {
  v: 1;
  kind?: "pretrial" | "lesson";
  tutorProfileId: string;
  studentProfileId: string;
  subject: Subject;
  lessonStartInput: string;
  plannedTutorAt: string;
  plannedStudentAt: string;
  plannedStudentCatalogAt?: string;
  catalogSent?: boolean;
  tutorSent: boolean;
  typoSim: boolean;
  pasteSim: boolean;
  /** Pre-trial DM copy */
  pair?: PretrialPair;
  pretrialContentHash?: string;
  /** In-lesson timeline (lesson chats) */
  inLesson?: InLessonThread;
  lessonLength?: LessonLengthMode;
  /** Both profiles joined classroom (lesson chats). */
  classroomJoined?: boolean;
  /** Last in-lesson bubble sent (lesson second) — F5 resume cursor. */
  lastSentAtSec?: number;
};

function lessonArmedStillActive(snap: ArmedV1): boolean {
  if (!snap.inLesson) return false;
  const lessonStart = parseDatetimeLocalInput(snap.lessonStartInput);
  if (!lessonStart) return false;
  const endMs =
    lessonStart.getTime() + (snap.inLesson.durationSec ?? 3600) * 1000;
  return Date.now() <= endMs + 60_000;
}

function saveArmedKeys(armedKey: string, s: ArmedV1) {
  try {
    localStorage.setItem(armedKey, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

function loadArmedKeys(armedKey: string): ArmedV1 | null {
  try {
    const raw = localStorage.getItem(armedKey);
    if (!raw) return null;
    const o = JSON.parse(raw) as ArmedV1;
    if (o.v !== 1) return null;
    const kind = o.kind ?? (o.inLesson ? "lesson" : "pretrial");
    if (kind === "lesson") {
      if (!o.inLesson?.messages?.length) return null;
    } else if (!o.pair?.teacher || !o.pair?.student) {
      return null;
    }
    return { ...o, kind };
  } catch {
    return null;
  }
}

function clearArmedKeys(armedKey: string) {
  try {
    localStorage.removeItem(armedKey);
  } catch {
    /* ignore */
  }
}

const SCHEDULE_RUNNING_SUFFIX = ":schedule-running";

function markScheduleRunning(armedKey: string) {
  try {
    localStorage.setItem(`${armedKey}${SCHEDULE_RUNNING_SUFFIX}`, "1");
  } catch {
    /* ignore */
  }
}

function clearScheduleRunning(armedKey: string) {
  try {
    localStorage.removeItem(`${armedKey}${SCHEDULE_RUNNING_SUFFIX}`);
  } catch {
    /* ignore */
  }
}

function isScheduleRunning(armedKey: string): boolean {
  try {
    return localStorage.getItem(`${armedKey}${SCHEDULE_RUNNING_SUFFIX}`) === "1";
  } catch {
    return false;
  }
}

type StartOk = {
  ok: true;
  profileId: string;
  wsEndpoint: string;
  reusedRunningProfile?: boolean;
  recoveredZombieProfile?: boolean;
};
type StartErr = {
  ok: false;
  profileId: string;
  reason: string;
  code?: "preply_login_required" | "schedule_stopped";
  preplyUrl?: string;
};

async function parseStartProfileResponse(
  res: Response,
  profileId: string,
  t: (key: TranslationKey) => string,
): Promise<StartOk | StartErr> {
  const rawText = await res.text().catch(() => "");
  if (rawText.trim()) {
    try {
      const data = JSON.parse(rawText) as StartOk | StartErr;
      if (data && typeof data === "object" && "ok" in data) {
        return data;
      }
    } catch {
      // Plain-text/HTML error body (e.g. Next.js "Internal Server Error").
    }
  }
  if (!res.ok) {
    const reason =
      res.status >= 500
        ? t("dolphinOpenProfileServerError")
        : rawText.trim().slice(0, 240) || t("dolphinOpenProfileFailed");
    return { ok: false, profileId, reason };
  }
  return { ok: false, profileId, reason: t("dolphinOpenProfileFailed") };
}

function formatPlannedSend(d: Date, locale: Locale): string {
  const tz = getDolphinScheduleTimeZone();
  const tzLabel = dolphinScheduleTimeZoneLabel(tz);
  const wall = d.toLocaleString(locale === "vi" ? "vi-VN" : "en-US", {
    timeZone: tz,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
  return `${wall} ${tzLabel}`;
}

function formatBrowserLocalTime(d: Date, locale: Locale): string {
  return d.toLocaleString(locale === "vi" ? "vi-VN" : "en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatJoinCountdown(msLeft: number, locale: Locale): string {
  const totalSec = Math.max(0, Math.ceil(msLeft / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return locale === "vi"
      ? `${h} giờ ${m} phút ${s} giây`
      : `${h}h ${m}m ${s}s`;
  }
  if (m > 0) {
    return locale === "vi" ? `${m} phút ${s} giây` : `${m}m ${s}s`;
  }
  return locale === "vi" ? `${s} giây` : `${s}s`;
}

/** Sleep until `target` or return false if `isCancelled()` becomes true (wake every ≤60s). */
async function waitUntil(
  target: Date,
  isCancelled: () => boolean,
): Promise<boolean> {
  while (Date.now() < target.getTime()) {
    if (isCancelled()) return false;
    const left = target.getTime() - Date.now();
    const slice = Math.min(60_000, Math.max(1, left));
    const jittered = Math.min(
      slice,
      Math.max(1, Math.floor(slice * (0.88 + Math.random() * 0.22))),
    );
    await new Promise<void>((r) => setTimeout(r, jittered));
  }
  if (!isCancelled()) {
    await new Promise<void>((r) => setTimeout(r, randomPauseMs(0, 520)));
  }
  return !isCancelled();
}

export type DolphinOpenProfilePairPanelProps = {
  keys: DolphinProfilePanelKeys;
  idPrefix: string;
  allowed: boolean;
  panelTitle: string;
  /**
   * Preply lesson chats page only: home → Join/Enter classroom → in-lesson chat panel.
   * Launch Dolphin profile (`false`): Messages → open top thread → pre-trial hello only.
   */
  alwaysLessonChatTabs?: boolean;
  /** Stagger default schedule (e.g. pair B +2h on lesson chats page). */
  scheduleSlotOffsetMs?: number;
  dolphinProfiles?: DolphinProfileOption[] | null;
  dolphinProfilesLoading?: boolean;
  dolphinProfilesError?: string | null;
  onRetryDolphinProfiles?: () => void;
  /** When provided, hides the subject dropdown and uses this subject. */
  forcedSubject?: string;
  /** When provided, hides the lesson start field and uses this datetime-local value. */
  forcedLessonStart?: string;
  /** When provided, hides the tutor profile row and uses this Dolphin profile ID. */
  forcedTutorProfileId?: string;
  /** When provided, hides the flat student section and uses this student profile ID. */
  forcedStudentProfileId?: string;
  /** When provided, forces the catalog send datetime. */
  forcedStudentCatalogSendInput?: string;
  /** When provided, forces the student reply datetime. */
  forcedStudentSendInput?: string;
  /** When true, hides the panel section title. */
  hideTitle?: boolean;
  /** When true, strips the outer section/card wrapper and renders content directly (for embedding inside another form). */
  flat?: boolean;
  /** Dolphin bulk-create embed: no inner card border; fields align with form above. */
  embeddedLessonLayout?: boolean;
  /** When provided, Start profile first runs bulk create then the pretrial schedule. */
  bulkRunState?: BulkRunState | null;
};

export function DolphinOpenProfilePairPanel({
  keys,
  idPrefix,
  allowed,
  panelTitle,
  alwaysLessonChatTabs = false,
  scheduleSlotOffsetMs = 0,
  dolphinProfiles = null,
  dolphinProfilesLoading = false,
  dolphinProfilesError = null,
  onRetryDolphinProfiles,
  forcedSubject,
  forcedLessonStart,
  forcedTutorProfileId,
  forcedStudentProfileId,
  forcedStudentCatalogSendInput,
  forcedStudentSendInput,
  hideTitle = false,
  flat = false,
  embeddedLessonLayout = false,
  bulkRunState = null,
}: DolphinOpenProfilePairPanelProps) {
  const { t, locale } = useI18n();
  const { runBulkCreate, runBulkLogin } = useDolphin();
  // Keep a ref so async handlers can read latest dolphin state after awaiting runBulkCreate.
  const dolphinStateRef = useRef<DolphinState | null>(null);

  const initialForm = useMemo(
    () => initialFormFields(keys.formKey, scheduleSlotOffsetMs),
    [keys.formKey, scheduleSlotOffsetMs],
  );

  const [subject, setSubject] = useState<Subject>(
    (forcedSubject as Subject | undefined) ?? initialForm.subject,
  );

  // Sync forcedSubject when parent changes it (e.g. tutor picker changes).
  useEffect(() => {
    if (
      forcedSubject &&
      (SUBJECT_VALUES as readonly string[]).includes(forcedSubject)
    ) {
      setSubject(forcedSubject as Subject);
    }
  }, [forcedSubject]);
  const [lessonLength, setLessonLength] = useState<LessonLengthMode>(
    initialForm.lessonLength,
  );
  const [tutorVoiceGender, setTutorVoiceGender] = useState<TutorVoiceGender>(
    initialForm.tutorVoiceGender,
  );
  const [pair, setPair] = useState<PretrialPair | null>(null);
  const [pairLoading, setPairLoading] = useState(false);
  const [pairError, setPairError] = useState<string | null>(null);

  const [inLessonThread, setInLessonThread] = useState<InLessonThread | null>(
    null,
  );
  const [inLessonLoading, setInLessonLoading] = useState(false);
  const [inLessonError, setInLessonError] = useState<string | null>(null);
  const lastInLessonDepsRef = useRef<string>("");
  const inLessonThreadRef = useRef(inLessonThread);
  const inLessonLoadingRef = useRef(inLessonLoading);
  const inLessonErrorRef = useRef(inLessonError);

  useEffect(() => {
    inLessonThreadRef.current = inLessonThread;
    inLessonLoadingRef.current = inLessonLoading;
    inLessonErrorRef.current = inLessonError;
  }, [inLessonThread, inLessonLoading, inLessonError]);

  const [tutorProfileId, setTutorProfileId] = useState(
    forcedTutorProfileId ?? initialForm.tutorProfileId,
  );

  useEffect(() => {
    if (forcedTutorProfileId !== undefined) {
      setTutorProfileId(forcedTutorProfileId);
    }
  }, [forcedTutorProfileId]);
  const [studentProfileId, setStudentProfileId] = useState(
    forcedStudentProfileId ?? initialForm.studentProfileId,
  );

  useEffect(() => {
    if (forcedStudentProfileId !== undefined) {
      setStudentProfileId(forcedStudentProfileId);
    }
  }, [forcedStudentProfileId]);
  const [busy, setBusy] = useState(false);
  const [wsTutor, setWsTutor] = useState<string | null>(null);
  const [wsStudent, setWsStudent] = useState<string | null>(null);

  useEffect(() => {
    wsTutorRef.current = wsTutor;
  }, [wsTutor]);
  useEffect(() => {
    wsStudentRef.current = wsStudent;
  }, [wsStudent]);
  useEffect(() => {
    return () => {
      inLessonScheduleCancelRef.current?.();
      inLessonScheduleCancelRef.current = null;
    };
  }, []);

  useEffect(() => {
    wsTutorRef.current = wsTutor;
  }, [wsTutor]);
  useEffect(() => {
    wsStudentRef.current = wsStudent;
  }, [wsStudent]);
  useEffect(() => {
    return () => {
      inLessonScheduleCancelRef.current?.();
      inLessonScheduleCancelRef.current = null;
    };
  }, []);
  const [tutorStartError, setTutorStartError] = useState<string | null>(null);
  const [studentStartError, setStudentStartError] = useState<string | null>(
    null,
  );
  /** Shown after Start: DM preview (tutor/teacher first, then student). */
  const [pairPreviewShown, setPairPreviewShown] = useState(false);
  /** In-lesson timeline UI — only after Start (like pre-trial DM preview). */
  const [inLessonPreviewShown, setInLessonPreviewShown] = useState(false);
  /** Shown while waiting before Dolphin opens (lesson chats). */
  const [plannedLessonOpens, setPlannedLessonOpens] = useState<{
    tutorAt: Date;
    studentAt: Date;
  } | null>(null);
  const [lessonJoinCountdown, setLessonJoinCountdown] = useState<string | null>(
    null,
  );

  useEffect(() => {
    if (!busy || !plannedLessonOpens) {
      setLessonJoinCountdown(null);
      return;
    }
    const targetMs = plannedLessonOpens.tutorAt.getTime();
    function tick() {
      const left = targetMs - Date.now();
      if (left <= 0) {
        setLessonJoinCountdown(
          t("dolphinOpenProfileLessonPlannedOpensCountdownSoon"),
        );
        return;
      }
      setLessonJoinCountdown(
        t("dolphinOpenProfileLessonPlannedOpensCountdown").replace(
          "{countdown}",
          formatJoinCountdown(left, locale),
        ),
      );
    }
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [busy, plannedLessonOpens, locale, t]);

  /** Shown in flat/pretrial mode after Start — the 3 rolled phase times. */
  const [plannedPretrialPhases, setPlannedPretrialPhases] = useState<{
    catalogAt: Date;
    tutorAt: Date;
    studentAt: Date;
  } | null>(null);
  /** `YYYY-MM-DDTHH:mm` for `<input type="datetime-local" />` (local). */
  const [lessonStartInput, setLessonStartInput] = useState(() =>
    snapDatetimeLocalTo30(forcedLessonStart || initialForm.lessonStartInput),
  );

  // Sync forcedLessonStart when the parent (bulk-create form) changes it.
  useEffect(() => {
    if (forcedLessonStart !== undefined) {
      setLessonStartInput(snapDatetimeLocalTo30(forcedLessonStart));
    }
  }, [forcedLessonStart]);
  const [tutorSendInput, setTutorSendInput] = useState(
    initialForm.tutorSendInput,
  );
  const [studentCatalogSendInput, setStudentCatalogSendInput] = useState(
    forcedStudentCatalogSendInput ?? initialForm.studentCatalogSendInput,
  );
  const [studentSendInput, setStudentSendInput] = useState(
    forcedStudentSendInput ?? initialForm.studentSendInput,
  );

  useEffect(() => {
    if (forcedStudentCatalogSendInput !== undefined)
      setStudentCatalogSendInput(forcedStudentCatalogSendInput);
  }, [forcedStudentCatalogSendInput]);
  useEffect(() => {
    if (forcedStudentSendInput !== undefined)
      setStudentSendInput(forcedStudentSendInput);
  }, [forcedStudentSendInput]);
  const [assumeProfileOpen, setAssumeProfileOpen] = useState(
    initialForm.assumeProfileOpen ?? true,
  );

  const persistFormDraft = useCallback(() => {
    saveFormDraft(keys.formKey, {
      v: 1,
      tutorProfileId,
      studentProfileId,
      lessonStartInput,
      subject,
      lessonLength,
      tutorVoiceGender,
      tutorSendInput,
      studentCatalogSendInput,
      studentSendInput,
      assumeProfileOpen,
    });
  }, [
    keys.formKey,
    tutorProfileId,
    studentProfileId,
    lessonStartInput,
    subject,
    lessonLength,
    tutorVoiceGender,
    tutorSendInput,
    studentCatalogSendInput,
    studentSendInput,
    assumeProfileOpen,
  ]);

  useEffect(() => {
    if (!allowed) return;
    persistFormDraft();
  }, [allowed, persistFormDraft]);

  const [armedResume, setArmedResume] = useState<ArmedV1 | null>(null);
  const pairContentHashRef = useRef<string | null>(null);
  const catalogContentHashRef = useRef<string | null>(null);

  /** Bump to cancel in-flight waits when subject or lesson time changes. */
  const scheduleGenRef = useRef(0);
  const prevLessonStartInputRef = useRef<string | null>(null);
  const lessonAutoResumedRef = useRef(false);
  const scheduleAutoResumeRef = useRef(false);
  /** Set when user stops profiles; cleared after successful Preply login. */
  const profilesStoppedRef = useRef(false);
  const wsTutorRef = useRef<string | null>(null);
  const wsStudentRef = useRef<string | null>(null);
  const inLessonScheduleCancelRef = useRef<(() => void) | null>(null);
  const busyRef = useRef(false);
  const lessonTimelineActiveRef = useRef(false);
  const lessonVoiceFetchAbortRef = useRef<AbortController | null>(null);
  /** One voice arm per schedule generation — duplicate triggers cancel TTS on server. */
  const lessonVoiceArmedGenRef = useRef<number | null>(null);
  const preplyLoginInFlightRef = useRef(new Map<string, Promise<boolean>>());

  useEffect(() => {
    wsTutorRef.current = wsTutor;
  }, [wsTutor]);
  useEffect(() => {
    wsStudentRef.current = wsStudent;
  }, [wsStudent]);
  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);
  const { state: dolphinCtxState } = useDolphin();
  useEffect(() => {
    dolphinStateRef.current = dolphinCtxState;
  }, [dolphinCtxState]);
  useEffect(() => {
    return () => {
      if (busyRef.current || lessonTimelineActiveRef.current) {
        return;
      }
      inLessonScheduleCancelRef.current?.();
      inLessonScheduleCancelRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!allowed) return;
    const a = loadArmedKeys(keys.armedKey);
    if (!a) return;
    const kind = a.kind ?? (a.inLesson ? "lesson" : "pretrial");
    if (kind === "lesson" && lessonArmedStillActive(a)) {
      setArmedResume(a);
    } else if (
      kind !== "lesson" &&
      new Date(a.plannedStudentAt).getTime() > Date.now() + 8_000
    ) {
      setArmedResume(a);
    }
  }, [allowed, keys.armedKey]);

  useEffect(() => {
    const scheduleKey = `${lessonStartInput}|${studentCatalogSendInput}|${tutorSendInput}|${studentSendInput}`;
    if (
      prevLessonStartInputRef.current !== null &&
      prevLessonStartInputRef.current !== scheduleKey
    ) {
      scheduleGenRef.current += 1;
      clearArmedKeys(keys.armedKey);
      clearScheduleRunning(keys.armedKey);
      setArmedResume(null);
    }
    prevLessonStartInputRef.current = scheduleKey;
  }, [
    lessonStartInput,
    studentCatalogSendInput,
    tutorSendInput,
    studentSendInput,
    keys.armedKey,
  ]);

  const parsedLessonStart = useMemo(
    () => parseDatetimeLocalInput(lessonStartInput),
    [lessonStartInput],
  );

  const parsedSendPlan = useMemo(() => {
    const studentCatalogAt = parseDatetimeLocalInput(studentCatalogSendInput);
    const tutorAt = parseDatetimeLocalInput(tutorSendInput);
    const studentAt = parseDatetimeLocalInput(studentSendInput);
    if (!studentCatalogAt || !tutorAt || !studentAt) return null;
    return { studentCatalogAt, tutorAt, studentAt };
  }, [studentCatalogSendInput, tutorSendInput, studentSendInput]);

  const showPretrialScheduleUi = !alwaysLessonChatTabs;
  const showLessonStartUi = alwaysLessonChatTabs;

  const scheduleFeasible = alwaysLessonChatTabs
    ? parsedLessonStart !== null && !Number.isNaN(parsedLessonStart.getTime())
    : parsedSendPlan !== null &&
      isPretrialThreePhasePlanFeasible(
        parsedSendPlan.studentCatalogAt,
        parsedSendPlan.tutorAt,
        parsedSendPlan.studentAt,
      );

  function applyRandomOpenTimes() {
    const rolled = rollPretrialThreePhaseOpenTimes(parsedLessonStart);
    setStudentCatalogSendInput(
      formatDatetimeLocalValueExact(rolled.studentCatalogAt),
    );
    setTutorSendInput(formatDatetimeLocalValueExact(rolled.tutorAt));
    setStudentSendInput(formatDatetimeLocalValueExact(rolled.studentAt));
  }

  const pretrialMessagesWithinAutomationLimit =
    pair !== null &&
    normalizeMessageForPreplyComposer(pair.teacher).length <=
      PREPLY_HELLO_AUTOMATION_MAX_CHARS &&
    normalizeMessageForPreplyComposer(pair.student).length <=
      PREPLY_HELLO_AUTOMATION_MAX_CHARS &&
    normalizeMessageForPreplyComposer(pair.catalog).length <=
      PREPLY_HELLO_AUTOMATION_MAX_CHARS;

  const inLessonCharsOk =
    inLessonThread?.messages.every(
      (m) =>
        normalizeMessageForPreplyComposer(m.text).length <=
        PREPLY_HELLO_AUTOMATION_MAX_CHARS,
    ) ?? false;

  const lessonAutomationReady =
    alwaysLessonChatTabs &&
    inLessonThread !== null &&
    !inLessonLoading &&
    inLessonError === null &&
    inLessonThread.messages.length >= 2 &&
    inLessonCharsOk;

  useEffect(() => {
    if (!busy) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [busy]);

  const lastPretrialSubjectRef = useRef<Subject | null>(null);

  useEffect(() => {
    if (!allowed || alwaysLessonChatTabs) return;
    if (lastPretrialSubjectRef.current !== subject) {
      scheduleGenRef.current += 1;
      lastPretrialSubjectRef.current = subject;
    }
    const prior = loadArmedKeys(keys.armedKey);
    if (prior && prior.subject !== subject) {
      clearArmedKeys(keys.armedKey);
      setArmedResume(null);
    }
    let cancelled = false;
    setPair(null);
    setPairError(null);
    setWsTutor(null);
    setWsStudent(null);
    setTutorStartError(null);
    setStudentStartError(null);
    setPairPreviewShown(false);
    setPairLoading(true);
    (async () => {
      try {
        const res = await fetch("/api/preply-chat-pair", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kind: "pretrial_pair",
            subject,
            pretrialExcludeHashes: loadHashRingKeys(keys.ringKey),
            catalogExcludeHashes: loadHashRingKeys(keys.catalogRingKey),
          }),
        });
        const raw = (await res.json().catch(() => null)) as {
          messages?: { role: string; text: string }[];
          error?: string;
          pretrialContentHash?: string;
          catalogContentHash?: string;
          catalog?: string;
        } | null;
        if (!res.ok) {
          const msg = raw?.error || "Request failed";
          if (!cancelled) setPairError(msg);
          return;
        }
        const msgs = raw?.messages;
        if (!Array.isArray(msgs) || msgs.length < 2) {
          if (!cancelled) setPairError("Invalid response");
          return;
        }
        const teacher = msgs.find((m) => m.role === "teacher")?.text;
        const student = msgs.find((m) => m.role === "student")?.text;
        const catalog =
          typeof raw?.catalog === "string" && raw.catalog.trim()
            ? raw.catalog
            : "";
        if (!teacher || !student || !catalog) {
          if (!cancelled) setPairError("Invalid response");
          return;
        }
        if (!cancelled) {
          setPair({ teacher, student, catalog });
          pairContentHashRef.current =
            typeof raw?.pretrialContentHash === "string"
              ? raw.pretrialContentHash
              : null;
          catalogContentHashRef.current =
            typeof raw?.catalogContentHash === "string"
              ? raw.catalogContentHash
              : null;
        }
      } catch {
        if (!cancelled) setPairError("Network error");
      } finally {
        if (!cancelled) setPairLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [subject, allowed, keys.ringKey, keys.armedKey, alwaysLessonChatTabs]);

  useEffect(() => {
    if (!allowed || !alwaysLessonChatTabs) return;
    const depKey = `${subject}:${lessonLength}`;
    const armedSnap = loadArmedKeys(keys.armedKey);
    const armedInLesson =
      armedSnap?.kind === "lesson" &&
      armedSnap.inLesson?.messages &&
      armedSnap.inLesson.messages.length >= 2
        ? armedSnap.inLesson
        : null;

    if (armedInLesson) {
      if (lastInLessonDepsRef.current !== depKey) {
        lastInLessonDepsRef.current = depKey;
      }
      setInLessonThread(armedInLesson);
      setInLessonError(null);
      setInLessonLoading(false);
      return;
    }

    // Slot B / empty pair: skip OpenAI until both Dolphin profiles are chosen (saves ~50s server work on page load).
    if (!tutorProfileId.trim() || !studentProfileId.trim()) {
      setInLessonThread(null);
      setInLessonError(null);
      setInLessonLoading(false);
      return;
    }

    if (lastInLessonDepsRef.current !== depKey) {
      const armedLesson = loadArmedKeys(keys.armedKey);
      const lessonRunning =
        busyRef.current ||
        lessonTimelineActiveRef.current ||
        (armedLesson?.kind === "lesson" && armedLesson.tutorSent);
      if (!lessonRunning) {
        scheduleGenRef.current += 1;
      }
      lastInLessonDepsRef.current = depKey;
    }
    const ac = new AbortController();
    let cancelled = false;
    setInLessonPreviewShown(false);
    setInLessonThread(null);
    setInLessonError(null);
    setInLessonLoading(true);
    (async () => {
      try {
        const kind = lessonLength === "trial_25" ? "trial" : "session2";
        const session2DurationSec =
          lessonLength === "session_50"
            ? (3000 as const)
            : lessonLength === "session_110"
              ? (6600 as const)
              : undefined;
        const res = await fetch("/api/preply-chat-pair", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: ac.signal,
          body: JSON.stringify({
            kind,
            subject,
            ...(session2DurationSec != null ? { session2DurationSec } : {}),
          }),
        });
        const raw = (await res.json().catch(() => null)) as {
          messages?: { role: string; text: string; atSec?: number }[];
          durationSec?: number;
          error?: string;
        } | null;
        if (!res.ok) {
          const msg = raw?.error || "Request failed";
          if (!cancelled) setInLessonError(msg);
          return;
        }
        const msgs = raw?.messages;
        if (!Array.isArray(msgs) || msgs.length < 2) {
          if (!cancelled) setInLessonError("Invalid response");
          return;
        }
        const normalized: InLessonMessage[] = [];
        for (const m of msgs) {
          if (m.role !== "teacher" && m.role !== "student") continue;
          if (typeof m.text !== "string" || !m.text.trim()) continue;
          normalized.push({
            role: m.role,
            text: m.text,
            ...(typeof m.atSec === "number" ? { atSec: m.atSec } : {}),
          });
        }
        if (normalized.length < 2) {
          if (!cancelled) setInLessonError("Invalid response");
          return;
        }
        const durationSec =
          typeof raw?.durationSec === "number" && raw.durationSec > 0
            ? raw.durationSec
            : lessonLength === "trial_25"
              ? 25 * 60
              : lessonLength === "session_50"
                ? 50 * 60
                : 110 * 60;
        if (!cancelled) {
          setInLessonThread({ messages: normalized, durationSec });
          setInLessonError(null);
        }
      } catch (e) {
        if (cancelled || ac.signal.aborted) return;
        const aborted =
          (e instanceof DOMException || e instanceof Error) &&
          e.name === "AbortError";
        if (aborted) return;
        if (!cancelled) setInLessonError("Network error");
      } finally {
        if (!cancelled) setInLessonLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      ac.abort();
    };
  }, [
    subject,
    lessonLength,
    allowed,
    alwaysLessonChatTabs,
    keys.armedKey,
    tutorProfileId,
    studentProfileId,
  ]);

  const automationMessagesReady = alwaysLessonChatTabs
    ? Boolean(tutorProfileId.trim()) &&
      Boolean(studentProfileId.trim()) &&
      scheduleFeasible &&
      !(inLessonError && !inLessonThread)
    : !pairLoading && pair !== null && pairError === null;

  const messagesWithinAutomationCharLimit = alwaysLessonChatTabs
    ? !inLessonThread || inLessonCharsOk
    : pretrialMessagesWithinAutomationLimit;

  async function fetchInLessonThreadFromApi(
    timeoutMs: number,
  ): Promise<InLessonThread | null> {
    const kind = lessonLength === "trial_25" ? "trial" : "session2";
    const session2DurationSec =
      lessonLength === "session_50"
        ? (3000 as const)
        : lessonLength === "session_110"
          ? (6600 as const)
          : undefined;
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const res = await fetch("/api/preply-chat-pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ac.signal,
        body: JSON.stringify({
          kind,
          subject,
          ...(session2DurationSec != null ? { session2DurationSec } : {}),
        }),
      });
      const raw = (await res.json().catch(() => null)) as {
        messages?: { role: string; text: string; atSec?: number }[];
        durationSec?: number;
        error?: string;
      } | null;
      if (!res.ok) {
        const msg = raw?.error || "Request failed";
        setInLessonError(msg);
        return null;
      }
      const msgs = raw?.messages;
      if (!Array.isArray(msgs) || msgs.length < 2) {
        setInLessonError("Invalid response");
        return null;
      }
      const normalized: InLessonMessage[] = [];
      for (const m of msgs) {
        if (m.role !== "teacher" && m.role !== "student") continue;
        if (typeof m.text !== "string" || !m.text.trim()) continue;
        normalized.push({
          role: m.role,
          text: m.text,
          ...(typeof m.atSec === "number" ? { atSec: m.atSec } : {}),
        });
      }
      if (normalized.length < 2) {
        setInLessonError("Invalid response");
        return null;
      }
      const durationSec =
        typeof raw?.durationSec === "number" && raw.durationSec > 0
          ? raw.durationSec
          : lessonLength === "trial_25"
            ? 25 * 60
            : lessonLength === "session_50"
              ? 50 * 60
              : 110 * 60;
      const thread = { messages: normalized, durationSec };
      setInLessonThread(thread);
      setInLessonError(null);
      setInLessonLoading(false);
      inLessonThreadRef.current = thread;
      return thread;
    } catch (e) {
      const aborted =
        (e instanceof DOMException || e instanceof Error) &&
        e.name === "AbortError";
      if (!aborted) setInLessonError("Network error");
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  function beginInLessonThreadPromise(
    existing: InLessonThread | null | undefined,
    timeoutMs = 120_000,
  ): Promise<InLessonThread | null> {
    if (existing && existing.messages.length >= 2) {
      return Promise.resolve(existing);
    }
    const armed = loadArmedKeys(keys.armedKey);
    if (armed?.inLesson?.messages && armed.inLesson.messages.length >= 2) {
      setInLessonThread(armed.inLesson);
      inLessonThreadRef.current = armed.inLesson;
      return Promise.resolve(armed.inLesson);
    }
    if (inLessonThreadRef.current?.messages.length) {
      return Promise.resolve(inLessonThreadRef.current);
    }
    return fetchInLessonThreadFromApi(timeoutMs);
  }

  type PostStartInLesson = {
    bubbles: { atSec: number; text: string }[];
    durationSec: number;
    anchorMs: number;
  };

  async function readLocalMacAudioStatus(): Promise<{
    voicePlaying?: boolean;
    voicePreparing?: boolean;
    running?: boolean;
  } | null> {
    if (
      typeof window === "undefined" ||
      !isLocalMacAudioClientHost(window.location.hostname)
    ) {
      return null;
    }
    try {
      const res = await fetch("/api/local-mac-audio-on");
      return (await res.json().catch(() => null)) as {
        voicePlaying?: boolean;
        voicePreparing?: boolean;
        running?: boolean;
      } | null;
    } catch {
      return null;
    }
  }

  /** macOS: ffmpeg pump TTS dialogue into BlackHole when classroom is live. */
  async function triggerLocalMacAudioOn(
    thread: InLessonThread | null,
    lessonStartMs: number,
    opts?: { scheduleGen?: number; retry?: boolean },
  ): Promise<void> {
    if (!alwaysLessonChatTabs || typeof window === "undefined") return;
    if (!isLocalMacAudioClientHost(window.location.hostname)) return;
    if (profilesStoppedRef.current) return;

    const gen = opts?.scheduleGen ?? scheduleGenRef.current;
    const st = await readLocalMacAudioStatus();
    if (st?.voicePlaying || st?.voicePreparing) return;
    if (!opts?.retry && lessonVoiceArmedGenRef.current === gen) return;

    if (
      lessonVoiceArmedGenRef.current !== null &&
      lessonVoiceArmedGenRef.current !== gen &&
      lessonVoiceFetchAbortRef.current
    ) {
      lessonVoiceFetchAbortRef.current.abort();
      lessonVoiceFetchAbortRef.current = null;
    }

    lessonVoiceArmedGenRef.current = gen;

    const payload = thread
      ? {
          voice: {
            messages: thread.messages,
            durationSec: thread.durationSec,
            lessonStartMs,
            tutorGender: tutorVoiceGender,
          },
        }
      : undefined;

    const voiceAbort = new AbortController();
    lessonVoiceFetchAbortRef.current = voiceAbort;

    try {
      toast.info(t("dolphinOpenProfileLessonVoicePreparing"));
      const res = await fetch("/api/local-mac-audio-on", {
        method: "POST",
        headers: payload ? { "Content-Type": "application/json" } : undefined,
        body: payload ? JSON.stringify(payload) : undefined,
        signal: voiceAbort.signal,
      });
      if (
        profilesStoppedRef.current ||
        lessonVoiceFetchAbortRef.current !== voiceAbort
      ) {
        return;
      }
      const json = (await res.json().catch(() => null)) as {
        mode?: string;
        segmentCount?: number;
        voiceError?: string;
        error?: string;
        skipped?: boolean;
        cancelled?: boolean;
      } | null;
      if (json?.cancelled || profilesStoppedRef.current) return;
      if (!res.ok) {
        toast.warning(
          json?.error || t("dolphinOpenProfileLessonVoiceFailed"),
        );
        return;
      }
      if (json?.skipped) {
        toast.warning(t("dolphinOpenProfileLessonVoiceSkipped"));
        return;
      }
      if (json?.mode === "voice") {
        toast.success(
          t("dolphinOpenProfileLessonVoiceStarted")
            .replace("{n}", String(json.segmentCount ?? "?"))
            .replace(
              "{gender}",
              tutorVoiceGender === "female"
                ? t("dolphinOpenProfileTutorVoiceFemale")
                : t("dolphinOpenProfileTutorVoiceMale"),
            ),
        );
        return;
      }
    } catch (e) {
      if (
        (e instanceof DOMException || e instanceof Error) &&
        e.name === "AbortError"
      ) {
        return;
      }
      if (profilesStoppedRef.current) return;
      toast.warning(t("dolphinOpenProfileLessonVoiceFailed"));
    } finally {
      if (lessonVoiceFetchAbortRef.current === voiceAbort) {
        lessonVoiceFetchAbortRef.current = null;
      }
    }
  }

  async function ensureLocalMacLessonVoice(
    thread: InLessonThread,
    lessonStartMs: number,
    scheduleGen: number,
  ): Promise<void> {
    const st = await readLocalMacAudioStatus();
    if (st?.voicePlaying || st?.voicePreparing) return;
    await triggerLocalMacAudioOn(thread, lessonStartMs, {
      scheduleGen,
      retry: true,
    });
  }

  async function triggerLocalMacAudioOff(): Promise<void> {
    if (!alwaysLessonChatTabs || typeof window === "undefined") return;
    if (!isLocalMacAudioClientHost(window.location.hostname)) return;
    lessonVoiceFetchAbortRef.current?.abort();
    lessonVoiceFetchAbortRef.current = null;
    try {
      await Promise.allSettled([
        fetch("/api/local-mac-audio-on", { method: "DELETE" }),
        fetch("/api/blackhole-feed", { method: "DELETE" }),
      ]);
    } catch {
      /* optional */
    }
  }

  /** Student on /login — auto-login from Supabase or Dolphin Notes creds. */
  async function ensurePreplyLoginFromProfileNotes(
    profileId: string,
    opts?: { quiet?: boolean },
  ): Promise<boolean> {
    const id = profileId.trim();
    if (!id) return false;

    const inflight = preplyLoginInFlightRef.current.get(id);
    if (inflight) return inflight;

    const task = ensurePreplyLoginFromProfileNotesInner(id, opts);
    preplyLoginInFlightRef.current.set(id, task);
    try {
      return await task;
    } finally {
      if (preplyLoginInFlightRef.current.get(id) === task) {
        preplyLoginInFlightRef.current.delete(id);
      }
    }
  }

  async function ensurePreplyLoginFromProfileNotesInner(
    id: string,
    opts?: { quiet?: boolean },
  ): Promise<boolean> {
    const fail = (msg: string) => {
      if (!opts?.quiet) panelToastError(msg);
      return false;
    };

    try {
      const credsRes = await authFetch(
        `/api/dolphin/profile-creds?profileId=${encodeURIComponent(id)}`,
      );
      const credsJson = (await credsRes.json().catch(() => null)) as
        | {
            ok: true;
            creds: {
              email: string;
              password: string;
              totp: string;
              preplyDisplayName?: string;
              mailProvider?: "gmail" | "hotmail";
              mailReaderLine?: string;
            } | null;
            reason?: string;
          }
        | { ok: false; reason?: string }
        | null;

      if (!credsRes.ok || !credsJson?.ok) {
        return fail(
          credsJson && "reason" in credsJson && credsJson.reason
            ? credsJson.reason
            : t("dolphinOpenProfileAutoLoginNoCreds"),
        );
      }
      if (!credsJson.creds) {
        return fail(credsJson.reason ?? t("dolphinOpenProfileAutoLoginNoCreds"));
      }

      if (!opts?.quiet) {
        panelToastInfo(t("dolphinOpenProfileAutoLoginTrying"));
      }

      const { email, password, totp, mailProvider, mailReaderLine } =
        credsJson.creds;
      const preplyLocale = locale === "vi" ? "vi" : "en";

      const openLoginTab = async (knownWs?: string) =>
        openPreplyLoginTab(authFetch, {
          profileId: id,
          preplyLocale,
          ...(knownWs ? { knownWsEndpoint: knownWs } : {}),
        });

      let knownWs =
        readCachedDolphinWsEndpoint(id) ??
        (id === studentProfileId.trim() ? wsStudentRef.current : null) ??
        undefined;
      let open = await openLoginTab(knownWs);
      if (
        !open.ok &&
        /automation \(cdp\) is not responding|already running/i.test(
          open.reason ?? "",
        )
      ) {
        clearCachedDolphinWsEndpoint(id);
        knownWs = undefined;
        open = await openLoginTab();
      }
      if (!open.ok) {
        return fail(open.reason ?? t("dolphinOpenProfileFailed"));
      }
      if (open.alreadyLoggedIn) {
        toast.success(t("dolphinOpenProfileAutoLoginOk"));
        return true;
      }

      const { res: preplyRes, json: preplyJson } = await submitPreplyLogin(
        authFetch,
        {
          profileId: id,
          email,
          password,
          preplyLocale,
          wsEndpoint: open.wsEndpoint,
        },
      );

      if (preplyRes.ok && preplyJson?.ok) {
        toast.success(t("dolphinOpenProfileAutoLoginOk"));
        return true;
      }

      const needsFullLogin =
        Boolean(totp.trim()) ||
        mailProvider === "hotmail" ||
        Boolean(mailReaderLine?.trim());

      if (needsFullLogin) {
        const loginRes = await authFetch("/api/dolphin/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            profileId: id,
            email,
            password,
            totp: totp.trim(),
            mailProvider: mailProvider ?? "gmail",
            ...(mailProvider === "hotmail" && mailReaderLine?.trim()
              ? { mailReaderLine: mailReaderLine.trim() }
              : {}),
            ...(open.wsEndpoint ? { knownWsEndpoint: open.wsEndpoint } : {}),
          }),
        });
        const loginJson = (await loginRes.json().catch(() => null)) as
          | { ok: true; wsEndpoint?: string }
          | { ok: false; reason?: string }
          | null;
        if (loginRes.ok && loginJson?.ok) {
          if (loginJson.wsEndpoint) {
            writeCachedDolphinWsEndpoint(id, loginJson.wsEndpoint);
          }
          toast.success(t("dolphinOpenProfileAutoLoginOk"));
          return true;
        }
        return fail(
          (loginJson && "reason" in loginJson && loginJson.reason) ||
            (preplyJson && "reason" in preplyJson && preplyJson.reason) ||
            t("dolphinOpenProfileFailed"),
        );
      }

      return fail(
        (preplyJson && "reason" in preplyJson && preplyJson.reason) ||
          t("dolphinOpenProfileFailed"),
      );
    } catch (e) {
      return fail(
        e instanceof Error ? e.message : t("dolphinOpenProfileNetworkError"),
      );
    }
  }

  async function postStart(
    profileId: string,
    preplyHelloMessage: string,
    typing: { typoSim: boolean; pasteSim: boolean },
    lessonEntryRole: "tutor" | "student",
    inLesson?: PostStartInLesson,
    /** false = home → Join / Enter classroom only (no hello in Messages). */
    openHello = true,
    opts?: {
      forcePreplyAutomation?: boolean;
      homeWarmup?: boolean;
      /** Lesson chats: launch Dolphin window only (no Preply CDP yet). */
      browserOnly?: boolean;
      /** Lobby Enter classroom / home Join — no chat. */
      preplyEnterClassroomOnly?: boolean;
    },
  ): Promise<StartOk | StartErr> {
    if (profilesStoppedRef.current) {
      return {
        ok: false,
        profileId,
        reason: "Schedule stopped.",
        code: "schedule_stopped",
      };
    }
    try {
      if (!opts?.browserOnly) {
        await new Promise<void>((r) => setTimeout(r, randomPauseMs(80, 1_400)));
      }
      if (profilesStoppedRef.current) {
        return {
          ok: false,
          profileId,
          reason: "Schedule stopped.",
          code: "schedule_stopped",
        };
      }
      const preplyLocale = locale === "vi" ? "vi" : "en";
      const useInLesson = Boolean(inLesson?.bubbles.length);
      const knownWsEndpoint = readCachedDolphinWsEndpoint(profileId);
      const homeWarmup = Boolean(opts?.homeWarmup);
      const pretrialLaunch = !alwaysLessonChatTabs;
      const profileAlreadyOpen =
        Boolean(knownWsEndpoint) &&
        !profilesStoppedRef.current &&
        assumeProfileOpen;
      const attachOnly =
        profileAlreadyOpen && !openHello && !alwaysLessonChatTabs && !homeWarmup;
      const messagesOnly = pretrialLaunch && profileAlreadyOpen && openHello;
      const browserOnly = Boolean(opts?.browserOnly) || attachOnly;
      const res = await authFetch("/api/dolphin/start-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId,
          ...(knownWsEndpoint ? { knownWsEndpoint } : {}),
          ...(profileAlreadyOpen ? { profileAlreadyOpen: true } : {}),
          ...(opts?.forcePreplyAutomation ? { forcePreplyAutomation: true } : {}),
          ...(opts?.preplyEnterClassroomOnly
            ? { preplyEnterClassroomOnly: true, forcePreplyAutomation: true }
            : {}),
          ...(browserOnly ? { browserOnly: true } : {}),
          ...(messagesOnly ? { messagesOnly: true } : {}),
          ...(homeWarmup ? { preplyLessonHomeWarmup: true, preplyLocale } : {}),
          openRecentPreplyHello: openHello,
          preplyHelloMessage: useInLesson ? "." : preplyHelloMessage,
          ...(typing.typoSim ? { preplyHelloTypingTypoSim: true } : {}),
          ...(typing.pasteSim ? { preplyHelloTypingPasteSim: true } : {}),
          ...(browserOnly
            ? { preplyLocale }
            : alwaysLessonChatTabs && !homeWarmup
              ? { preplyLessonEntryRole: lessonEntryRole, preplyLocale }
              : homeWarmup
                ? {}
                : { preplyLocale }),
          ...(useInLesson && inLesson
            ? {
                preplyInLessonBubbles: inLesson.bubbles,
                preplyLessonDurationSec: inLesson.durationSec,
                preplyLessonTimelineAnchorMs: inLesson.anchorMs,
              }
            : {}),
        }),
      });
      const data = await parseStartProfileResponse(res, profileId, t);
      if (data.ok) {
        writeCachedDolphinWsEndpoint(profileId, data.wsEndpoint);
      } else {
        if (
          data.code !== "preply_login_required" ||
          /automation \(cdp\)|already running/i.test(data.reason)
        ) {
          clearCachedDolphinWsEndpoint(profileId);
        }
      }
      return data;
    } catch (e) {
      return {
        ok: false,
        profileId,
        reason: e instanceof Error ? e.message : t("dolphinOpenProfileFailed"),
      };
    }
  }

  async function ensureStudentPreplyLogin(sid: string): Promise<boolean> {
    return ensurePreplyLoginFromProfileNotes(sid);
  }

  type ScheduleMode = "fresh" | "resume";

  async function runStudentCatalogOutreach(
    sid: string,
    message: string,
    knownWsEndpoint?: string,
  ): Promise<boolean> {
    if (!message.trim()) return true;
    const preplyLocale = locale === "vi" ? "vi" : "en";
    try {
      const catalogRes = await authFetch(
        "/api/dolphin/preply-catalog-outreach",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            profileId: sid,
            subject,
            preplyLocale,
            message,
            ...(knownWsEndpoint ? { knownWsEndpoint } : {}),
          }),
        },
      );
      const catalogJson = (await catalogRes.json().catch(() => null)) as {
        ok?: boolean;
        reason?: string;
        wsEndpoint?: string;
      } | null;
      if (catalogRes.ok && catalogJson?.ok) {
        if (catalogJson.wsEndpoint) {
          writeCachedDolphinWsEndpoint(sid, catalogJson.wsEndpoint);
          wsStudentRef.current = catalogJson.wsEndpoint;
          setWsStudent(catalogJson.wsEndpoint);
        }
        return true;
      }
      toast.warning(
        catalogJson?.reason || t("dolphinOpenProfileCatalogOutreachWarn"),
      );
      return false;
    } catch {
      toast.warning(t("dolphinOpenProfileCatalogOutreachWarn"));
      return false;
    }
  }

  async function runScheduleCore(args: {
    mode: ScheduleMode;
    tid: string;
    sid: string;
    rolled: {
      studentCatalogAt?: Date;
      tutorAt: Date;
      studentAt: Date;
    };
    pairSnap: PretrialPair;
    myGen: number;
    contentHash: string | null;
    catalogAlreadySent?: boolean;
    tutorAlreadySent: boolean;
    /** Resume after F5 — thread from localStorage, not React state. */
    inLessonOverride?: InLessonThread | null;
    /** Lesson already started — open Dolphin immediately, skip schedule waits. */
    lessonOpenNow?: boolean;
    /** Skip the make-visible step — already done in a preceding runBulkCreate call. */
    skipMakeVisible?: boolean;
    /** Resume: classroom join already completed. */
    classroomJoinedAlready?: boolean;
    /** Resume: skip timeline bubbles at or before this lesson second. */
    resumeLastSentAtSec?: number;
  }): Promise<void> {
    const {
      mode,
      tid,
      sid,
      rolled,
      pairSnap,
      myGen,
      contentHash,
      catalogAlreadySent = false,
      tutorAlreadySent,
      inLessonOverride,
      lessonOpenNow = false,
      skipMakeVisible = false,
      classroomJoinedAlready = false,
      resumeLastSentAtSec = -1,
    } = args;
    const isCancelled = () =>
      scheduleGenRef.current !== myGen || profilesStoppedRef.current;

    setBusy(true);
    markScheduleRunning(keys.armedKey);
    const cachedTutorWs = tid ? readCachedDolphinWsEndpoint(tid) : undefined;
    const cachedStudentWs = sid ? readCachedDolphinWsEndpoint(sid) : undefined;
    setWsTutor(cachedTutorWs ?? null);
    setWsStudent(cachedStudentWs ?? null);
    wsTutorRef.current = cachedTutorWs ?? null;
    wsStudentRef.current = cachedStudentWs ?? null;
    setTutorStartError(null);
    setStudentStartError(null);
    setPairPreviewShown(!alwaysLessonChatTabs);
    if (alwaysLessonChatTabs) {
      setInLessonPreviewShown(true);
      setPlannedLessonOpens(rolled);
    } else {
      setPlannedLessonOpens(null);
    }

    const abortWait = (phase: "catalog" | "tutor" | "student") => {
      toast.warning(
        phase === "tutor"
          ? t("dolphinOpenProfileScheduleCancelledTutor")
          : phase === "catalog"
            ? t("dolphinOpenProfileScheduleCancelledCatalog")
            : t("dolphinOpenProfileScheduleCancelledStudent"),
      );
    };

    if (mode === "fresh" && contentHash) {
      pushHashToRingKeys(keys.ringKey, contentHash);
    }
    if (mode === "fresh" && catalogContentHashRef.current) {
      pushHashToRingKeys(keys.catalogRingKey, catalogContentHashRef.current);
    }

    try {
      let ilThread =
        inLessonOverride ?? (alwaysLessonChatTabs ? inLessonThread : null);

      const inLessonThreadPromise = alwaysLessonChatTabs
        ? beginInLessonThreadPromise(ilThread, 120_000)
        : null;

      if (mode === "fresh") {
        const typingArm = samplePreplyHelloTyping();
        if (alwaysLessonChatTabs && ilThread) {
          saveArmedKeys(keys.armedKey, {
            v: 1,
            kind: "lesson",
            tutorProfileId: tid,
            studentProfileId: sid,
            subject,
            lessonStartInput,
            lessonLength,
            inLesson: ilThread,
            plannedTutorAt: rolled.tutorAt.toISOString(),
            plannedStudentAt: rolled.studentAt.toISOString(),
            tutorSent: tutorAlreadySent,
            typoSim: typingArm.typoSim,
            pasteSim: typingArm.pasteSim,
          });
        } else if (!alwaysLessonChatTabs && rolled.studentCatalogAt) {
          saveArmedKeys(keys.armedKey, {
            v: 1,
            kind: "pretrial",
            tutorProfileId: tid,
            studentProfileId: sid,
            subject,
            lessonStartInput,
            pair: pairSnap,
            plannedStudentCatalogAt: rolled.studentCatalogAt.toISOString(),
            plannedTutorAt: rolled.tutorAt.toISOString(),
            plannedStudentAt: rolled.studentAt.toISOString(),
            catalogSent: catalogAlreadySent,
            tutorSent: tutorAlreadySent,
            typoSim: typingArm.typoSim,
            pasteSim: typingArm.pasteSim,
            pretrialContentHash: contentHash ?? "",
          });
        }
      }

      const anchorMs = Date.now();
      const tutorInLesson =
        ilThread && splitInLessonBubbles(ilThread, "teacher").length > 0
          ? {
              bubbles: splitInLessonBubbles(ilThread, "teacher"),
              durationSec: ilThread.durationSec,
              anchorMs,
            }
          : undefined;
      const studentInLesson =
        ilThread && splitInLessonBubbles(ilThread, "student").length > 0
          ? {
              bubbles: splitInLessonBubbles(ilThread, "student"),
              durationSec: ilThread.durationSec,
              anchorMs,
            }
          : undefined;

      const usePairedInLesson = Boolean(alwaysLessonChatTabs);

      if (!usePairedInLesson && assumeProfileOpen) {
        if (flat) {
          // Flat/pretrial: open tutor profile + navigate to home → Make visible.
          // Skipped when runBulkCreate already handled visibility in the same run.
          if (tid && !skipMakeVisible) {
            try {
              const cachedWs = readCachedDolphinWsEndpoint(tid);
              const visRes = await authFetch("/api/dolphin/start-profile", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  profileId: tid,
                  preplyTutorMakeVisibleOnly: true,
                  preplyLocale: locale === "vi" ? "vi" : "en",
                  profileAlreadyOpen: true,
                  ...(cachedWs ? { knownWsEndpoint: cachedWs } : {}),
                }),
              });
              if (isCancelled()) return;
              const visJson = (await visRes.json().catch(() => null)) as {
                ok?: boolean;
                wsEndpoint?: string;
                preplyTutorMadeVisible?: boolean;
              } | null;
              if (visJson?.ok && visJson.wsEndpoint) {
                writeCachedDolphinWsEndpoint(tid, visJson.wsEndpoint);
                setWsTutor(visJson.wsEndpoint);
                wsTutorRef.current = visJson.wsEndpoint;
              }
              if (visJson?.ok && visJson.preplyTutorMadeVisible === false) {
                toast.warning(
                  "Tutor profile still hidden — make it visible manually then continue.",
                );
              }
            } catch {
              // non-fatal: continue with schedule
            }
          }
        } else {
          const typingAttach = samplePreplyHelloTyping();
          const attachCalls: Promise<{ ok: boolean; wsEndpoint?: string }>[] = [
            postStart(tid, ".", typingAttach, "tutor", undefined, false),
            ...(sid
              ? [postStart(sid, ".", typingAttach, "student", undefined, false)]
              : []),
          ];
          const [tutorAttach, studentAttach] = await Promise.all(attachCalls);
          if (isCancelled()) return;
          if (tutorAttach.ok) {
            setWsTutor(tutorAttach.wsEndpoint ?? null);
            wsTutorRef.current = tutorAttach.wsEndpoint ?? null;
          }
          if (studentAttach?.ok) {
            setWsStudent(studentAttach.wsEndpoint ?? null);
            wsStudentRef.current = studentAttach.wsEndpoint ?? null;
          }
        }
      }

      if (usePairedInLesson) {
        const typingOpen = samplePreplyHelloTyping();
        const joinAt = rolled.tutorAt;
        let classroomJoined = classroomJoinedAlready;
        const needClassroomEntry =
          lessonOpenNow ||
          !classroomJoined ||
          !wsTutorRef.current ||
          !wsStudentRef.current;

        async function startLessonProfile(
          profileId: string,
          role: "tutor" | "student",
          homeWarmup: boolean,
        ): Promise<StartOk | StartErr | null> {
          if (!profileId) return null;
          return postStart(
            profileId,
            ".",
            typingOpen,
            role,
            undefined,
            false,
            { homeWarmup, forcePreplyAutomation: !homeWarmup },
          );
        }

        async function openProfileWindow(
          profileId: string,
          role: "tutor" | "student",
        ): Promise<StartOk | StartErr | null> {
          if (!profileId) return null;
          return postStart(
            profileId,
            ".",
            typingOpen,
            role,
            undefined,
            false,
            { browserOnly: true },
          );
        }

        async function enterClassroomNow(
          profileId: string,
          role: "tutor" | "student",
        ): Promise<StartOk | StartErr | null> {
          if (!profileId) return null;
          return postStart(
            profileId,
            ".",
            typingOpen,
            role,
            undefined,
            false,
            { preplyEnterClassroomOnly: true },
          );
        }

        // Open both profiles → /home in parallel; Join → Enter sequential per profile.
        if ((tid || sid) && !classroomJoinedAlready) {
          let tutorEnterOk = !tid || !needClassroomEntry;
          let studentEnterOk = !sid || !needClassroomEntry;

          const [tutorOpen, studentOpen] = await Promise.all([
            tid ? openProfileWindow(tid, "tutor") : Promise.resolve(null),
            sid ? openProfileWindow(sid, "student") : Promise.resolve(null),
          ]);
          if (isCancelled()) return;
          if (tutorOpen?.ok) {
            setWsTutor(tutorOpen.wsEndpoint);
            wsTutorRef.current = tutorOpen.wsEndpoint;
          }
          if (studentOpen?.ok) {
            setWsStudent(studentOpen.wsEndpoint);
            wsStudentRef.current = studentOpen.wsEndpoint;
          }

          if (needClassroomEntry && tutorOpen?.ok && tid) {
            const tutorEnter = await enterClassroomNow(tid, "tutor");
            if (isCancelled()) return;
            tutorEnterOk = Boolean(tutorEnter?.ok);
            if (tutorEnter?.ok) {
              setWsTutor(tutorEnter.wsEndpoint);
              wsTutorRef.current = tutorEnter.wsEndpoint;
              setTutorStartError(null);
            } else if (tutorEnter && !tutorEnter.ok) {
              setTutorStartError(
                tutorEnter.reason || t("dolphinOpenProfileFailed"),
              );
            }
          }

          if (needClassroomEntry && studentOpen?.ok && sid) {
            let studentEnter = await enterClassroomNow(sid, "student");
            if (isCancelled()) return;
            if (!studentEnter?.ok) {
              await new Promise<void>((r) =>
                setTimeout(r, randomPauseMs(800, 2_200)),
              );
              studentEnter = await enterClassroomNow(sid, "student");
              if (isCancelled()) return;
            }
            studentEnterOk = Boolean(studentEnter?.ok);
            if (studentEnter?.ok) {
              setWsStudent(studentEnter.wsEndpoint);
              wsStudentRef.current = studentEnter.wsEndpoint;
              setStudentStartError(null);
            } else if (studentEnter && !studentEnter.ok) {
              setStudentStartError(
                studentEnter.reason || t("dolphinOpenProfileFailed"),
              );
            }
          }

          if (needClassroomEntry) {
            classroomJoined = tutorEnterOk && studentEnterOk;
          }
        }

        if (needClassroomEntry && !classroomJoined) {
          if (!lessonOpenNow && Date.now() < joinAt.getTime()) {
            if (!(await waitUntil(joinAt, isCancelled))) {
              abortWait("tutor");
              return;
            }
          }
          await new Promise<void>((r) =>
            setTimeout(r, randomPauseMs(120, 800)),
          );
          if (isCancelled()) return;
          if (lessonOpenNow) {
            toast.info(t("dolphinOpenProfileLessonOpenNow"));
          } else {
            toast.info(t("dolphinOpenProfileLessonPairAutomationStarting"));
          }
          const tutorRes = await startLessonProfile(tid, "tutor", false);
          const studentRes = sid
            ? await startLessonProfile(sid, "student", false)
            : null;
          if (isCancelled()) return;

          if (tutorRes && !tutorRes.ok) {
            const reason = tutorRes.reason || t("dolphinOpenProfileFailed");
            setTutorStartError(reason);
            toast.warning(
              `${t("dolphinOpenProfileColumnTutor")}: ${reason}. ${t("dolphinOpenProfileLessonTutorOpenFailedContinue")}`,
            );
          } else if (tutorRes?.ok) {
            setWsTutor(tutorRes.wsEndpoint);
            wsTutorRef.current = tutorRes.wsEndpoint;
            setTutorStartError(null);
          }

          if (studentRes && !studentRes.ok) {
            const reason = studentRes.reason || t("dolphinOpenProfileFailed");
            setStudentStartError(reason);
            toast.warning(
              `${t("dolphinOpenProfileColumnStudent")}: ${reason}. ${t("dolphinOpenProfileLessonStudentOpenFailedContinue")}`,
            );
          } else if (studentRes?.ok) {
            setWsStudent(studentRes.wsEndpoint);
            wsStudentRef.current = studentRes.wsEndpoint;
            setStudentStartError(null);
          }

          classroomJoined = Boolean(tutorRes?.ok && studentRes?.ok);
          if (classroomJoined) {
            saveArmedKeys(keys.armedKey, {
              v: 1,
              kind: "lesson",
              tutorProfileId: tid,
              studentProfileId: sid,
              subject,
              lessonStartInput,
              lessonLength,
              inLesson: ilThread ?? undefined,
              plannedTutorAt: rolled.tutorAt.toISOString(),
              plannedStudentAt: rolled.studentAt.toISOString(),
              tutorSent: true,
              classroomJoined: true,
              lastSentAtSec:
                resumeLastSentAtSec >= 0 ? resumeLastSentAtSec : undefined,
              typoSim: typingOpen.typoSim,
              pasteSim: typingOpen.pasteSim,
            });
          }
        }

        if (inLessonThreadPromise) {
          const resolved = await inLessonThreadPromise;
          if (resolved) ilThread = resolved;
        }
        if (!ilThread || ilThread.messages.length < 2) {
          toast.error(
            inLessonErrorRef.current ||
              t("dolphinOpenProfileStartNeedsInLessonChat"),
          );
          return;
        }

        if (mode === "fresh" || lessonOpenNow) {
          const typingArm = samplePreplyHelloTyping();
          saveArmedKeys(keys.armedKey, {
            v: 1,
            kind: "lesson",
            tutorProfileId: tid,
            studentProfileId: sid,
            subject,
            lessonStartInput,
            lessonLength,
            inLesson: ilThread,
            plannedTutorAt: rolled.tutorAt.toISOString(),
            plannedStudentAt: rolled.studentAt.toISOString(),
            tutorSent: classroomJoined,
            classroomJoined,
            lastSentAtSec:
              resumeLastSentAtSec >= 0 ? resumeLastSentAtSec : undefined,
            typoSim: typingArm.typoSim,
            pasteSim: typingArm.pasteSim,
          });
        }

        const lessonStartParsed = parseDatetimeLocalInput(lessonStartInput);
        const lessonStartMs = lessonStartParsed?.getTime() ?? Date.now();
        const tutorWs = wsTutorRef.current;
        const studentWs = wsStudentRef.current;
        if (!tutorWs && !studentWs) {
          toast.error(t("dolphinOpenProfileFailed"));
          return;
        }
        if (!tutorWs) {
          toast.warning(
            `${t("dolphinOpenProfileColumnTutor")}: ${t("dolphinOpenProfileLessonTutorOpenFailedContinue")}`,
          );
        }
        if (!studentWs) {
          toast.warning(
            `${t("dolphinOpenProfileColumnStudent")}: ${t("dolphinOpenProfileLessonStudentOpenFailedContinue")}`,
          );
        }

        const timeline = ilThread.messages.map((m) => ({
          role: m.role,
          atSec: typeof m.atSec === "number" ? m.atSec : 0,
          text: m.text,
        }));
        const preplyLocale = locale === "vi" ? "vi" : "en";

        await ensureLocalMacLessonVoice(ilThread, lessonStartMs, myGen);

        inLessonScheduleCancelRef.current?.();
        lessonTimelineActiveRef.current = true;
        inLessonScheduleCancelRef.current = schedulePreplyInLessonTimeline({
          lessonStartMs,
          timeline,
          catchUpGapMs: 10_000,
          skipBeforeAtSec:
            resumeLastSentAtSec >= 0 ? resumeLastSentAtSec : undefined,
          onComplete: () => {
            lessonTimelineActiveRef.current = false;
            setBusy(false);
            setPlannedLessonOpens(null);
            clearArmedKeys(keys.armedKey);
            clearScheduleRunning(keys.armedKey);
            setArmedResume(null);
            void triggerLocalMacAudioOff();
          },
          sendBubble: async (bubble) => {
            if (profilesStoppedRef.current || scheduleGenRef.current !== myGen) {
              return;
            }

            const profileId = bubble.role === "teacher" ? tid : sid;
            const roleWs =
              bubble.role === "teacher"
                ? wsTutorRef.current
                : wsStudentRef.current;
            if (!roleWs) {
              toast.warning(
                `${bubble.role === "teacher" ? t("dolphinOpenProfileColumnTutor") : t("dolphinOpenProfileColumnStudent")}: ${t("dolphinOpenProfileFailed")}`,
              );
              return;
            }

            const postBubble = async (wsEndpoint: string) => {
              const res = await authFetch("/api/dolphin/send-in-lesson-bubble", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  profileId,
                  wsEndpoint,
                  text: bubble.text,
                  preplyLocale,
                }),
              });
              const json = (await res.json().catch(() => null)) as
                | { ok: true; wsEndpoint?: string }
                | { ok: false; reason?: string }
                | null;
              if (!res.ok || !json || !json.ok) {
                const reason =
                  json && "reason" in json && typeof json.reason === "string"
                    ? json.reason
                    : t("dolphinOpenProfileFailed");
                throw new Error(reason);
              }
              if (json.wsEndpoint) {
                writeCachedDolphinWsEndpoint(profileId, json.wsEndpoint);
                if (bubble.role === "teacher") {
                  wsTutorRef.current = json.wsEndpoint;
                  setWsTutor(json.wsEndpoint);
                } else {
                  wsStudentRef.current = json.wsEndpoint;
                  setWsStudent(json.wsEndpoint);
                }
              }
              const prev = loadArmedKeys(keys.armedKey);
              if (prev) {
                saveArmedKeys(keys.armedKey, {
                  ...prev,
                  classroomJoined: true,
                  tutorSent: true,
                  lastSentAtSec: bubble.atSec,
                });
              }
            };

            const rejoinStudentClassroom = async (): Promise<string | null> => {
              if (!sid || bubble.role !== "student" || isCancelled()) return null;
              const knownWs = wsStudentRef.current ?? roleWs;
              const rejoinRes = await authFetch("/api/dolphin/start-profile", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  profileId: sid,
                  knownWsEndpoint: knownWs,
                  profileAlreadyOpen: true,
                  forcePreplyAutomation: true,
                  openRecentPreplyHello: false,
                  preplyLessonEntryRole: "student",
                  preplyLocale,
                }),
              });
              const rejoinJson = (await rejoinRes.json().catch(() => null)) as
                | { ok: true; wsEndpoint?: string }
                | { ok: false; reason?: string }
                | null;
              if (!rejoinRes.ok || !rejoinJson?.ok || !rejoinJson.wsEndpoint) {
                return null;
              }
              writeCachedDolphinWsEndpoint(sid, rejoinJson.wsEndpoint);
              wsStudentRef.current = rejoinJson.wsEndpoint;
              setWsStudent(rejoinJson.wsEndpoint);
              return rejoinJson.wsEndpoint;
            };

            try {
              await postBubble(roleWs);
            } catch (firstErr) {
              if (bubble.role !== "student") {
                const reason =
                  firstErr instanceof Error
                    ? firstErr.message
                    : t("dolphinOpenProfileFailed");
                toast.warning(`${t("dolphinOpenProfileColumnTutor")}: ${reason}`);
                return;
              }
              try {
                const reboundWs = await rejoinStudentClassroom();
                if (!reboundWs) throw firstErr;
                await postBubble(reboundWs);
              } catch (e) {
                const reason =
                  e instanceof Error ? e.message : t("dolphinOpenProfileFailed");
                toast.warning(
                  `${t("dolphinOpenProfileColumnStudent")}: ${reason}`,
                );
              }
            }
          },
        });

        toast.info(t("dolphinOpenProfileLessonChatOnLessonClock"));
        toast.success(t("dolphinOpenProfileSuccessBoth"));
        return;
      }

      const pretrialCatalogAt = rolled.studentCatalogAt;
      if (
        !usePairedInLesson &&
        pretrialCatalogAt &&
        !catalogAlreadySent &&
        sid
      ) {
        if (!(await ensureStudentPreplyLogin(sid))) {
          return;
        }
        if (Date.now() < pretrialCatalogAt.getTime()) {
          if (!(await waitUntil(pretrialCatalogAt, isCancelled))) {
            abortWait("catalog");
            return;
          }
        }
        await new Promise<void>((r) =>
          setTimeout(r, randomPauseMs(100, 2_200)),
        );
        await runStudentCatalogOutreach(
          sid,
          pairSnap.catalog,
          wsStudentRef.current ?? undefined,
        );
        if (isCancelled()) return;
        if (!alwaysLessonChatTabs) {
          const prev = loadArmedKeys(keys.armedKey);
          if (prev) {
            saveArmedKeys(keys.armedKey, {
              ...prev,
              plannedStudentCatalogAt: pretrialCatalogAt.toISOString(),
              catalogSent: true,
            });
          }
        }
        await new Promise<void>((r) =>
          setTimeout(r, randomPauseMs(400, 1_400)),
        );
      }

      if (!tutorAlreadySent && tid) {
        // Guard: tutor should not message before the student profile exists/logged in.
        // (In flat/create mode, student may be empty until after signup/book flow completes.)
        if (!sid) {
          toast.error(
            "Student profile is missing — skip tutor message until the student account is created/logged in.",
          );
          return;
        }
        if (Date.now() < rolled.tutorAt.getTime()) {
          if (!(await waitUntil(rolled.tutorAt, isCancelled))) {
            abortWait("tutor");
            return;
          }
        }
        await new Promise<void>((r) =>
          setTimeout(r, randomPauseMs(120, 2_200)),
        );
        if (isCancelled()) return;
        const typingTutor = samplePreplyHelloTyping();
        if (isCancelled()) return;
        const tutorRes = await postStart(
          tid,
          pairSnap.teacher,
          typingTutor,
          "tutor",
          tutorInLesson,
          // Don't auto-send hello/messages; open chat only.
          false,
        );
        if (isCancelled()) return;
        if (!tutorRes.ok) {
          setTutorStartError(tutorRes.reason || t("dolphinOpenProfileFailed"));
          toast.error(tutorRes.reason || t("dolphinOpenProfileFailed"));
          return;
        }
        setWsTutor(tutorRes.wsEndpoint);
        if (!alwaysLessonChatTabs) {
          const prev = loadArmedKeys(keys.armedKey);
          saveArmedKeys(keys.armedKey, {
            v: 1,
            kind: "pretrial",
            tutorProfileId: tid,
            studentProfileId: sid,
            subject,
            lessonStartInput,
            pair: pairSnap,
            plannedStudentCatalogAt:
              pretrialCatalogAt?.toISOString() ?? prev?.plannedStudentCatalogAt,
            plannedTutorAt: rolled.tutorAt.toISOString(),
            plannedStudentAt: rolled.studentAt.toISOString(),
            catalogSent: true,
            tutorSent: true,
            typoSim: typingTutor.typoSim,
            pasteSim: typingTutor.pasteSim,
            pretrialContentHash: contentHash ?? "",
          });
        }
        wsTutorRef.current = tutorRes.wsEndpoint;
        await new Promise<void>((r) =>
          setTimeout(r, randomPauseMs(400, 1_400)),
        );
      }

      if (Date.now() < rolled.studentAt.getTime()) {
        if (!(await waitUntil(rolled.studentAt, isCancelled))) {
          abortWait("student");
          return;
        }
      }

      await new Promise<void>((r) => setTimeout(r, randomPauseMs(100, 2_400)));
      if (isCancelled()) return;
      if (sid) {
        const typingStudent = samplePreplyHelloTyping();
        if (isCancelled()) return;
        const studentRes = await postStart(
          sid,
          pairSnap.student,
          typingStudent,
          "student",
          studentInLesson,
          false,
        );
        if (isCancelled()) return;
        if (!studentRes.ok) {
          setStudentStartError(
            studentRes.reason || t("dolphinOpenProfileFailed"),
          );
          toast.error(t("dolphinOpenProfileSuccessPartial"));
          return;
        }
        setWsStudent(studentRes.wsEndpoint);
        wsStudentRef.current = studentRes.wsEndpoint;
      }

      toast.success(t("dolphinOpenProfileSuccessBoth"));
      clearArmedKeys(keys.armedKey);
      clearScheduleRunning(keys.armedKey);
      setArmedResume(null);
    } catch {
      toast.error(t("dolphinOpenProfileNetworkError"));
    } finally {
      if (!lessonTimelineActiveRef.current) {
        setBusy(false);
        setPlannedLessonOpens(null);
      }
      if (scheduleGenRef.current === myGen && !lessonTimelineActiveRef.current) {
        clearScheduleRunning(keys.armedKey);
      }
    }
  }

  function dismissArmedResume() {
    clearArmedKeys(keys.armedKey);
    setArmedResume(null);
  }

  async function stopDolphinProfilesViaApi(
    profileIds: string[],
  ): Promise<void> {
    const unique = [...new Set(profileIds.map((id) => id.trim()).filter(Boolean))];
    if (unique.length === 0) return;
    const results = await Promise.allSettled(
      unique.map(async (profileId) => {
        const res = await authFetch("/api/dolphin/stop-profile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ profileId }),
        });
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
        } | null;
        if (!res.ok || !json?.ok) {
          throw new Error(profileId);
        }
      }),
    );
    const failed = results.filter((r) => r.status === "rejected").length;
    if (failed > 0 && failed < unique.length) {
      toast.warning(t("dolphinOpenProfileStopPartial"));
    } else if (failed > 0) {
      toast.warning(t("dolphinOpenProfileStopIdle"));
    }
  }

  async function handleStopProfiles() {
    profilesStoppedRef.current = true;
    scheduleGenRef.current += 1;
    lessonVoiceArmedGenRef.current = null;
    await triggerLocalMacAudioOff();
    scheduleAutoResumeRef.current = true;
    lessonTimelineActiveRef.current = false;
    inLessonScheduleCancelRef.current?.();
    inLessonScheduleCancelRef.current = null;
    clearArmedKeys(keys.armedKey);
    clearScheduleRunning(keys.armedKey);
    setArmedResume(null);
    setInLessonPreviewShown(false);
    setPlannedLessonOpens(null);
    setPlannedPretrialPhases(null);
    setBusy(false);
    const tid = tutorProfileId.trim();
    const sid = studentProfileId.trim();
    if (tid) clearCachedDolphinWsEndpoint(tid);
    if (sid) clearCachedDolphinWsEndpoint(sid);
    setWsTutor(null);
    setWsStudent(null);
    wsTutorRef.current = null;
    wsStudentRef.current = null;
    setTutorStartError(null);
    setStudentStartError(null);
    await stopDolphinProfilesViaApi([tid, sid]);
    toast.info(t("dolphinOpenProfileStopSuccess"));
  }

  async function resumeFromSnap(snap: ArmedV1) {
    const kind = snap.kind ?? (snap.inLesson ? "lesson" : "pretrial");
    const studentAtMs = new Date(snap.plannedStudentAt).getTime();
    if (studentAtMs <= Date.now() && kind !== "lesson") {
      toast.error(t("dolphinOpenProfileResumeExpired"));
      dismissArmedResume();
      return;
    }
    if (kind !== "lesson" && snap.subject !== subject) {
      toast.error(t("dolphinOpenProfileResumeSubjectMismatch"));
      return;
    }

    setTutorProfileId(snap.tutorProfileId);
    setStudentProfileId(snap.studentProfileId);
    setLessonStartInput(snapDatetimeLocalTo30(snap.lessonStartInput));
    const catalogAt = snap.plannedStudentCatalogAt
      ? new Date(snap.plannedStudentCatalogAt)
      : new Date(new Date(snap.plannedTutorAt).getTime() - 10 * 60 * 1000);
    setStudentCatalogSendInput(formatDatetimeLocalValueExact(catalogAt));
    setTutorSendInput(
      formatDatetimeLocalValueExact(new Date(snap.plannedTutorAt)),
    );
    setStudentSendInput(
      formatDatetimeLocalValueExact(new Date(snap.plannedStudentAt)),
    );
    if (kind === "lesson") {
      setPair(null);
      if (snap.subject) setSubject(snap.subject);
      if (snap.lessonLength) setLessonLength(snap.lessonLength);
      if (snap.inLesson) {
        setInLessonThread(snap.inLesson);
        setInLessonPreviewShown(true);
      }
    } else if (snap.pair) {
      setPair(snap.pair);
    }

    const lessonStart = parseDatetimeLocalInput(snap.lessonStartInput);
    const lessonPlan =
      kind === "lesson" && lessonStart
        ? rollLessonProfileOpenPlan(lessonStart)
        : null;
    const savedTutorAt = new Date(snap.plannedTutorAt);
    const savedStudentAt = new Date(snap.plannedStudentAt);
    const preserveSavedLessonOpens =
      Boolean(lessonPlan) &&
      !lessonPlan!.openNow &&
      !(snap.classroomJoined ?? snap.tutorSent) &&
      !Number.isNaN(savedTutorAt.getTime()) &&
      !Number.isNaN(savedStudentAt.getTime());
    const rolled =
      lessonPlan != null
        ? {
            tutorAt: preserveSavedLessonOpens ? savedTutorAt : lessonPlan.tutorAt,
            studentAt: preserveSavedLessonOpens
              ? savedStudentAt
              : lessonPlan.studentAt,
            openNow: lessonPlan.openNow,
          }
        : {
            studentCatalogAt: catalogAt,
            tutorAt: new Date(snap.plannedTutorAt),
            studentAt: new Date(snap.plannedStudentAt),
            openNow: false,
          };
    if (kind === "lesson" && rolled.openNow) {
      toast.info(t("dolphinOpenProfileLessonOpenNow"));
    }
    const myGen = scheduleGenRef.current;
    pairContentHashRef.current = snap.pretrialContentHash || null;

    await runScheduleCore({
      mode: "resume",
      tid: snap.tutorProfileId.trim(),
      sid: snap.studentProfileId.trim(),
      rolled:
        kind === "lesson"
          ? { tutorAt: rolled.tutorAt, studentAt: rolled.studentAt }
          : {
              studentCatalogAt: catalogAt,
              tutorAt: new Date(snap.plannedTutorAt),
              studentAt: new Date(snap.plannedStudentAt),
            },
      pairSnap: snap.pair ?? { teacher: "", student: "", catalog: "" },
      myGen,
      contentHash: snap.pretrialContentHash || null,
      catalogAlreadySent: snap.catalogSent ?? false,
      tutorAlreadySent: snap.tutorSent,
      classroomJoinedAlready: snap.classroomJoined ?? snap.tutorSent ?? false,
      resumeLastSentAtSec: snap.lastSentAtSec ?? -1,
      inLessonOverride: snap.inLesson,
      lessonOpenNow: rolled.openNow,
    });
  }

  async function handleResumeArmed() {
    const snap = armedResume ?? loadArmedKeys(keys.armedKey);
    if (!snap) return;
    await resumeFromSnap(snap);
  }

  /** After HMR / tab reload: continue an in-flight pretrial schedule without Stop. */
  useEffect(() => {
    if (!allowed || scheduleAutoResumeRef.current) return;
    const snap = loadArmedKeys(keys.armedKey);
    if (!snap || !isScheduleRunning(keys.armedKey)) return;
    const kind = snap.kind ?? (snap.inLesson ? "lesson" : "pretrial");
    if (kind === "lesson") {
      if (!lessonArmedStillActive(snap)) {
        clearScheduleRunning(keys.armedKey);
        return;
      }
    } else if (new Date(snap.plannedStudentAt).getTime() <= Date.now() + 8_000) {
      clearScheduleRunning(keys.armedKey);
      return;
    }
    scheduleAutoResumeRef.current = true;
    void resumeFromSnap(snap);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed, keys.armedKey]);

  /**
   * Pretrial: catalog (student) → tutor Messages → student Messages (first inbox).
   * Each phase is awaited in order with its own scheduled time.
   */
  async function handleStartBoth() {
    if (!allowed) return;
    if (busy) {
      toast.warning(t("dolphinOpenProfileScheduleBusy"));
      return;
    }
    const tid = tutorProfileId.trim();
    const sid = studentProfileId.trim();
    // In flat/create mode the student profile doesn't exist yet — only require tutor.
    if (!flat && (!tid || !sid)) {
      toast.error(t("dolphinOpenProfileNeedBothIds"));
      return;
    }
    // flat mode: tutor is optional (auto-rotate), no blocking check needed
    if (!alwaysLessonChatTabs) {
      if (!automationMessagesReady || !pair) {
        toast.error(t("dolphinOpenProfileStartNeedsPair"));
        return;
      }
    }

    if (!messagesWithinAutomationCharLimit) {
      toast.error(
        t("dolphinOpenProfilePretrialMessageTooLong").replace(
          "{max}",
          String(PREPLY_HELLO_AUTOMATION_MAX_CHARS),
        ),
      );
      return;
    }

    let lessonOpenNow = false;
    const rolled = alwaysLessonChatTabs
      ? (() => {
          if (!parsedLessonStart) {
            toast.error(t("dolphinOpenProfileInvalidLessonStart"));
            return null;
          }
          const plan = rollLessonProfileOpenPlan(parsedLessonStart);
          lessonOpenNow = plan.openNow;
          return plan;
        })()
      : (() => {
          // In flat/create mode: auto-roll imminent times when inputs are empty
          if (!parsedSendPlan) {
            if (!flat) {
              toast.error(t("dolphinOpenProfileInvalidOpenTimes"));
              return null;
            }
            const autoRolled = rollImminentThreePhaseOpenTimes();
            const newCatalog = formatDatetimeLocalValueExact(
              autoRolled.studentCatalogAt,
            );
            const newTutor = formatDatetimeLocalValueExact(autoRolled.tutorAt);
            const newStudent = formatDatetimeLocalValueExact(
              autoRolled.studentAt,
            );
            setStudentCatalogSendInput(newCatalog);
            setTutorSendInput(newTutor);
            setStudentSendInput(newStudent);
            setPlannedPretrialPhases({
              catalogAt: autoRolled.studentCatalogAt,
              tutorAt: autoRolled.tutorAt,
              studentAt: autoRolled.studentAt,
            });
            return {
              studentCatalogAt: autoRolled.studentCatalogAt,
              tutorAt: autoRolled.tutorAt,
              studentAt: autoRolled.studentAt,
            };
          }
          if (
            !isPretrialThreePhasePlanFeasible(
              parsedSendPlan.studentCatalogAt,
              parsedSendPlan.tutorAt,
              parsedSendPlan.studentAt,
            )
          ) {
            toast.error(t("dolphinOpenProfileSendPlanNotFeasible"));
            return null;
          }
          setPlannedPretrialPhases({
            catalogAt: parsedSendPlan.studentCatalogAt,
            tutorAt: parsedSendPlan.tutorAt,
            studentAt: parsedSendPlan.studentAt,
          });
          return parsedSendPlan;
        })();
    if (!rolled) {
      return;
    }

    // ── Merged flow: create + login profiles first (if bulk pairs available) ──
    let resolvedSid = sid;
    const studentIdKnown = Boolean(sid.trim());
    if (
      bulkRunState &&
      bulkRunState.canRun &&
      bulkRunState.pairs.length > 0
    ) {
      setBusy(true);
      try {
        if (!studentIdKnown) {
          await runBulkCreate(bulkRunState.pairs, bulkRunState.values);
        } else {
          resolvedSid = sid.trim();
          if (
            profilesStoppedRef.current ||
            !readCachedDolphinWsEndpoint(resolvedSid)
          ) {
            await runBulkLogin(
              bulkRunState.pairs,
              bulkRunState.values,
              { studentProfileId: resolvedSid },
            );
            if (dolphinStateRef.current?.status === "failed") {
              toast.error(
                dolphinStateRef.current.errorMessage ??
                  t("dolphinOpenProfileFailed"),
              );
              setBusy(false);
              return;
            }
            profilesStoppedRef.current = false;
            const ws = readCachedDolphinWsEndpoint(resolvedSid);
            if (ws) {
              wsStudentRef.current = ws;
              setWsStudent(ws);
            }
          }
        }
      } catch {
        toast.error(t("dolphinOpenProfileNetworkError"));
        setBusy(false);
        return;
      }
      const latestStatus = dolphinStateRef.current?.status;
      if (latestStatus === "cancelled" || latestStatus === "failed") {
        setBusy(false);
        return;
      }
      // If sid was empty (profile just created), fetch fresh profile list to resolve it.
      if (!resolvedSid && bulkRunState.pairs[0]?.name) {
        try {
          const res = await authFetch("/api/dolphin/list-profiles");
          const json = (await res.json().catch(() => null)) as {
            ok: true;
            profiles: { value: string; label: string }[];
          } | null;
          if (json?.ok) {
            const expectedName = bulkRunState.pairs[0].name
              .trim()
              .toLowerCase();
            const match = json.profiles.find(
              (p) => p.label.trim().toLowerCase() === expectedName,
            );
            if (match) {
              resolvedSid = match.value;
              setStudentProfileId(match.value);
            }
          }
        } catch {
          /* non-fatal: schedule proceeds with empty sid (student steps skipped) */
        }
      }
    }

    if (
      alwaysLessonChatTabs &&
      typeof window !== "undefined" &&
      isLocalMacAudioClientHost(window.location.hostname)
    ) {
      setBusy(true);
      void fetch("/api/local-mac-audio-on")
        .then((r) => r.json().catch(() => null))
        .then((j: { enabled?: boolean; voiceEnabled?: boolean; devOnly?: boolean } | null) => {
          if (j?.devOnly || !j?.enabled || !j?.voiceEnabled) {
            toast.info(t("dolphinOpenProfileLessonVoiceDevOnlyHint"));
          }
        })
        .catch(() => {});
    }

    persistFormDraft();

    scheduleGenRef.current += 1;
    lessonVoiceArmedGenRef.current = null;
    profilesStoppedRef.current = false;
    scheduleAutoResumeRef.current = false;
    setTutorStartError(null);
    setStudentStartError(null);
    dismissArmedResume();
    lessonAutoResumedRef.current = true;

    const myGen = scheduleGenRef.current;
    const pairSnap = alwaysLessonChatTabs
      ? { teacher: "", student: "", catalog: "" }
      : pair!;

    const ilOverride =
      alwaysLessonChatTabs && inLessonThreadRef.current
        ? inLessonThreadRef.current
        : undefined;

    const didBulkCreate =
      bulkRunState &&
      bulkRunState.canRun &&
      bulkRunState.pairs.length > 0 &&
      !studentIdKnown;

    try {
      await runScheduleCore({
        mode: "fresh",
        tid,
        sid: resolvedSid,
        rolled,
        pairSnap,
        myGen,
        contentHash: pairContentHashRef.current,
        tutorAlreadySent: false,
        inLessonOverride: ilOverride,
        lessonOpenNow,
        // runBulkCreate already made the tutor visible — skip duplicate call.
        skipMakeVisible: Boolean(didBulkCreate),
      });
    } catch {
      if (alwaysLessonChatTabs) setBusy(false);
      toast.error(t("dolphinOpenProfileNetworkError"));
    }
  }

  const inputClass = DOLPHIN_INPUT_CLASS;

  const compactLabelTd =
    "w-28 whitespace-nowrap px-3 py-2 align-middle text-xs font-medium text-zinc-600 dark:text-zinc-400";
  const compactValueTd = "px-3 py-2 align-middle";
  const inlineLabelClass =
    "mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400";
  const rowLabelTd = alwaysLessonChatTabs
    ? compactLabelTd
    : "whitespace-nowrap px-4 py-3 font-medium text-zinc-800 dark:text-zinc-200";
  const rowValueTd = alwaysLessonChatTabs ? compactValueTd : "px-4 py-3";

  const tableColSpan = showPretrialScheduleUi ? 3 : 2;

  /** Running schedule — show Stop/Cancel (keep visible even after start errors). */
  const profileRunActive =
    flat
      ? busy || armedResume !== null
      : busy ||
        armedResume !== null ||
        Boolean(wsTutor) ||
        Boolean(wsStudent);

  const lessonControlBar = (
    <div
      className={
        alwaysLessonChatTabs
          ? "space-y-2 rounded-xl border border-zinc-200 bg-zinc-50/80 p-3 dark:border-zinc-600 dark:bg-zinc-800/50"
          : "space-y-2"
      }
    >
      <div className="flex flex-col gap-2 sm:flex-row">
        {profileRunActive ? (
          <button
            type="button"
            onClick={() => void handleStopProfiles()}
            disabled={!allowed}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-red-300 bg-white px-4 py-3 text-sm font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-800 dark:bg-zinc-900 dark:text-red-300 dark:hover:bg-red-950/40"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : null}
            {t("dolphinOpenProfileStop")}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void handleStartBoth()}
            disabled={
              !allowed ||
              !automationMessagesReady ||
              (!alwaysLessonChatTabs && pairLoading) ||
              !messagesWithinAutomationCharLimit
            }
            className={`inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white ${alwaysLessonChatTabs ? "bg-zinc-900 py-3" : "rounded-xl bg-zinc-900 py-3"}`}
          >
            {bulkRunState?.canRun && bulkRunState.pairs.length > 0
              ? `Start profile`
              : alwaysLessonChatTabs
                ? t("dolphinOpenProfileSubmitLessonWithVoice")
                : t("dolphinOpenProfileSubmit")}
          </button>
        )}
      </div>
      {process.env.NODE_ENV === "development" ? (
        <p
          className="text-center font-mono text-[10px] text-zinc-400 dark:text-zinc-500"
          data-dev-build-stamp={
            process.env.NEXT_PUBLIC_DEV_BUILD_STAMP ?? "no-stamp"
          }
        >
          dev build {process.env.NEXT_PUBLIC_DEV_BUILD_STAMP ?? "?"}
        </p>
      ) : null}
    </div>
  );

  return (
    <section aria-labelledby={`${idPrefix}-heading`} className="scroll-mt-4">
      {!hideTitle && !flat && !alwaysLessonChatTabs && (
        <h2
          id={`${idPrefix}-heading`}
          className="mb-3 text-sm font-semibold tracking-tight text-zinc-800 dark:text-zinc-200"
        >
          {panelTitle}
        </h2>
      )}
      <div
        id={`${idPrefix}-card`}
        className={
          flat
            ? ""
            : alwaysLessonChatTabs
              ? embeddedLessonLayout
                ? "w-full"
                : "w-full overflow-visible rounded-xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-700 dark:bg-zinc-900"
              : "overflow-visible rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-700 dark:bg-zinc-900"
        }
      >
        {alwaysLessonChatTabs && !flat ? (
          <div className={embeddedLessonLayout ? "space-y-3" : "space-y-3 p-3"}>
            {!forcedSubject ? (
              <Field
                label={t("dolphinOpenProfileSubjectLabel")}
                htmlFor={`${idPrefix}-subject`}
              >
                <select
                  id={`${idPrefix}-subject`}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value as Subject)}
                  disabled={busy || !allowed}
                  className={inputClass}
                >
                  {SUBJECT_VALUES.map((value) => (
                    <option key={value} value={value}>
                      {SUBJECT_DROPDOWN_LABELS[value] ?? SUBJECT_LABELS[value]}
                    </option>
                  ))}
                </select>
              </Field>
            ) : null}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field
                label={t("preplyChatLessonLength")}
                htmlFor={`${idPrefix}-lesson-length`}
              >
                <select
                  id={`${idPrefix}-lesson-length`}
                  value={lessonLength}
                  onChange={(e) =>
                    setLessonLength(e.target.value as LessonLengthMode)
                  }
                  disabled={busy || !allowed}
                  className={inputClass}
                >
                  <option value="trial_25">{t("preplyChatLenTrial25")}</option>
                  <option value="session_50">
                    {t("preplyChatLenSession50")}
                  </option>
                  <option value="session_110">
                    {t("preplyChatLenSession110")}
                  </option>
                </select>
              </Field>
              {alwaysLessonChatTabs ? (
                <Field
                  label={t("dolphinOpenProfileTutorVoiceGender")}
                  htmlFor={`${idPrefix}-tutor-voice-gender`}
                >
                  <select
                    id={`${idPrefix}-tutor-voice-gender`}
                    value={tutorVoiceGender}
                    onChange={(e) =>
                      setTutorVoiceGender(
                        e.target.value === "female" ? "female" : "male",
                      )
                    }
                    disabled={busy || !allowed}
                    className={inputClass}
                  >
                    <option value="male">
                      {t("dolphinOpenProfileTutorVoiceMale")}
                    </option>
                    <option value="female">
                      {t("dolphinOpenProfileTutorVoiceFemale")}
                    </option>
                  </select>
                </Field>
              ) : null}
            </div>
            <div
              className={`grid grid-cols-1 gap-3 ${forcedLessonStart === undefined ? "sm:grid-cols-2" : ""}`}
            >
              {forcedLessonStart === undefined ? (
                <Field
                  label={t("dolphinOpenProfileLessonStartLabel")}
                  htmlFor={`${idPrefix}-lesson-datetime`}
                >
                  <DatetimeLocal30Input
                    id={`${idPrefix}-lesson-datetime`}
                    value={lessonStartInput}
                    onChange={setLessonStartInput}
                    disabled={busy || !allowed}
                    variant="compact"
                    className="w-full"
                  />
                </Field>
              ) : null}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {!forcedTutorProfileId ? (
                <Field
                  label={t("dolphinOpenProfileColumnTutor")}
                  htmlFor={`${idPrefix}-id-tutor`}
                >
                  <DolphinProfileIdSelect
                    id={`${idPrefix}-id-tutor`}
                    value={tutorProfileId}
                    onChange={setTutorProfileId}
                    disabled={!allowed || busy}
                    profiles={dolphinProfiles}
                    loading={dolphinProfilesLoading}
                    error={dolphinProfilesError}
                    onRetry={onRetryDolphinProfiles}
                    retryLabel={t("dolphinOpenProfileListRetry")}
                    roleHint="tutor"
                    pickLabel={t("dolphinOpenProfilePickProfile")}
                    pickFromListLabel={t("dolphinOpenProfilePickFromList")}
                    manualPlaceholder={t("dolphinOpenProfileIdPlaceholder")}
                    inputClassName={inputClass}
                  />
                </Field>
              ) : null}
              {!forcedStudentProfileId ? (
                <Field
                  label={t("dolphinOpenProfileColumnStudent")}
                  htmlFor={`${idPrefix}-id-student`}
                >
                  <DolphinProfileIdSelect
                    id={`${idPrefix}-id-student`}
                    value={studentProfileId}
                    onChange={setStudentProfileId}
                    disabled={!allowed || busy}
                    profiles={dolphinProfiles}
                    loading={dolphinProfilesLoading}
                    error={dolphinProfilesError}
                    onRetry={onRetryDolphinProfiles}
                    retryLabel={t("dolphinOpenProfileListRetry")}
                    roleHint="student"
                    pickLabel={t("dolphinOpenProfilePickProfile")}
                    pickFromListLabel={t("dolphinOpenProfilePickFromList")}
                    manualPlaceholder={t("dolphinOpenProfileIdPlaceholder")}
                    inputClassName={inputClass}
                  />
                </Field>
              ) : null}
            </div>
            {inLessonError ? (
              <p className="text-xs text-red-600 dark:text-red-400">
                {t("dolphinOpenProfileInLessonLoadError")}
              </p>
            ) : null}
          </div>
        ) : (
        <div className={flat ? "" : "overflow-x-auto"}>
          <table
            className={`w-full border-collapse text-left text-sm ${flat ? "" : "min-w-[320px]"}`}
          >
            <tbody
              className={
                flat
                  ? "divide-y divide-zinc-100 dark:divide-zinc-800"
                  : "divide-y divide-zinc-200 dark:divide-zinc-700"
              }
            >
              <tr className={flat ? "" : "bg-zinc-50/90 dark:bg-zinc-800/50"}>
                <td
                  colSpan={tableColSpan}
                  className={flat ? "align-middle" : "px-4 py-3 align-middle"}
                >
                  <div className="flex flex-col gap-3">
                    {!forcedSubject && !flat && (
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                        <label
                          htmlFor={`${idPrefix}-subject`}
                          className="shrink-0 text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-300"
                        >
                          {t("dolphinOpenProfileSubjectLabel")}
                        </label>
                        <select
                          id={`${idPrefix}-subject`}
                          value={subject}
                          onChange={(e) =>
                            setSubject(e.target.value as Subject)
                          }
                          disabled={busy || !allowed}
                          className="w-full min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 shadow-sm transition focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-zinc-400 dark:focus:ring-zinc-400/20"
                        >
                          {SUBJECT_VALUES.map((value) => (
                            <option key={value} value={value}>
                              {SUBJECT_DROPDOWN_LABELS[value] ??
                                SUBJECT_LABELS[value]}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    {alwaysLessonChatTabs ? (
                      <>
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                          <label
                            htmlFor={`${idPrefix}-lesson-length`}
                            className="shrink-0 text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-300"
                          >
                            {t("preplyChatLessonLength")}
                          </label>
                          <select
                            id={`${idPrefix}-lesson-length`}
                            value={lessonLength}
                            onChange={(e) =>
                              setLessonLength(e.target.value as LessonLengthMode)
                            }
                            disabled={busy || !allowed}
                            className="w-full min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 shadow-sm dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
                          >
                            <option value="trial_25">
                              {t("preplyChatLenTrial25")}
                            </option>
                            <option value="session_50">
                              {t("preplyChatLenSession50")}
                            </option>
                            <option value="session_110">
                              {t("preplyChatLenSession110")}
                            </option>
                          </select>
                        </div>
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                          <label
                            htmlFor={`${idPrefix}-tutor-voice-gender-flat`}
                            className="shrink-0 text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-300"
                          >
                            {t("dolphinOpenProfileTutorVoiceGender")}
                          </label>
                          <select
                            id={`${idPrefix}-tutor-voice-gender-flat`}
                            value={tutorVoiceGender}
                            onChange={(e) =>
                              setTutorVoiceGender(
                                e.target.value === "female" ? "female" : "male",
                              )
                            }
                            disabled={busy || !allowed}
                            className="w-full min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 shadow-sm dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
                          >
                            <option value="male">
                              {t("dolphinOpenProfileTutorVoiceMale")}
                            </option>
                            <option value="female">
                              {t("dolphinOpenProfileTutorVoiceFemale")}
                            </option>
                          </select>
                        </div>
                      </>
                    ) : null}
                  </div>
                  {(showPretrialScheduleUi || showLessonStartUi) &&
                  !flat &&
                  forcedLessonStart === undefined ? (
                    <div className="mt-3 flex flex-col gap-2">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                        <label
                          htmlFor={`${idPrefix}-lesson-datetime`}
                          className="shrink-0 text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-300"
                        >
                          {t("dolphinOpenProfileLessonStartLabel")}
                        </label>
                        <DatetimeLocal30Input
                          id={`${idPrefix}-lesson-datetime`}
                          value={lessonStartInput}
                          onChange={setLessonStartInput}
                          disabled={busy || !allowed}
                          className="min-w-0 flex-1"
                        />
                        {showPretrialScheduleUi ? (
                          <button
                            type="button"
                            onClick={applyRandomOpenTimes}
                            disabled={busy || !allowed}
                            className="shrink-0 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-800 shadow-sm hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
                          >
                            {t("dolphinOpenProfileRandomOpenTimes")}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                  {alwaysLessonChatTabs ? (
                    <>
                      {inLessonError ? (
                        <p className="mt-2 text-xs text-red-600 dark:text-red-400">
                          {t("dolphinOpenProfileInLessonLoadError")}
                        </p>
                      ) : null}
                    </>
                  ) : (
                    <>
                      {pairError ? (
                        <p className="mt-2 text-xs text-red-600 dark:text-red-400">
                          {t("dolphinOpenProfilePairLoadError")}
                        </p>
                      ) : null}
                    </>
                  )}
                </td>
              </tr>
              {!flat && !alwaysLessonChatTabs && !forcedTutorProfileId && (
                <tr>
                  <td className={rowLabelTd}>
                    {t("dolphinOpenProfileColumnTutor")}
                  </td>
                  <td className={rowValueTd}>
                    <DolphinProfileIdSelect
                      id={`${idPrefix}-id-tutor`}
                      value={tutorProfileId}
                      onChange={setTutorProfileId}
                      disabled={!allowed || busy}
                      profiles={dolphinProfiles}
                      loading={dolphinProfilesLoading}
                      error={dolphinProfilesError}
                      onRetry={onRetryDolphinProfiles}
                      retryLabel={t("dolphinOpenProfileListRetry")}
                      roleHint="tutor"
                      pickLabel={t("dolphinOpenProfilePickProfile")}
                      pickFromListLabel={t("dolphinOpenProfilePickFromList")}
                      manualPlaceholder={t("dolphinOpenProfileIdPlaceholder")}
                      inputClassName={inputClass}
                    />
                  </td>
                  {showPretrialScheduleUi ? (
                    <td className="px-4 py-3 align-top">
                      <DatetimeLocal30Input
                        id={`${idPrefix}-tutor-open`}
                        value={tutorSendInput}
                        onChange={setTutorSendInput}
                        disabled={!allowed || busy}
                        variant="compact"
                        minuteMode="any"
                        className="max-w-[min(100%,20rem)]"
                      />
                    </td>
                  ) : null}
                </tr>
              )}
              {!flat && !alwaysLessonChatTabs && (
                <tr>
                  <td className={rowLabelTd}>
                    {t("dolphinOpenProfileColumnStudent")}
                  </td>
                  <td className={rowValueTd}>
                    <DolphinProfileIdSelect
                      id={`${idPrefix}-id-student`}
                      value={studentProfileId}
                      onChange={setStudentProfileId}
                      disabled={!allowed || busy}
                      profiles={dolphinProfiles}
                      loading={dolphinProfilesLoading}
                      error={dolphinProfilesError}
                      onRetry={onRetryDolphinProfiles}
                      retryLabel={t("dolphinOpenProfileListRetry")}
                      roleHint="student"
                      pickLabel={t("dolphinOpenProfilePickProfile")}
                      pickFromListLabel={t("dolphinOpenProfilePickFromList")}
                      manualPlaceholder={t("dolphinOpenProfileIdPlaceholder")}
                      inputClassName={inputClass}
                    />
                  </td>
                  {showPretrialScheduleUi ? (
                    <td className="px-4 py-3 align-top">
                      <div className="flex max-w-[min(100%,20rem)] flex-col gap-2">
                        <div>
                          <label
                            htmlFor={`${idPrefix}-student-catalog-open`}
                            className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400"
                          >
                            {t("dolphinOpenProfileStudentCatalogOpenLabel")}
                          </label>
                          <DatetimeLocal30Input
                            id={`${idPrefix}-student-catalog-open`}
                            value={studentCatalogSendInput}
                            onChange={setStudentCatalogSendInput}
                            disabled={!allowed || busy}
                            variant="compact"
                            minuteMode="any"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`${idPrefix}-student-open`}
                            className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400"
                          >
                            {t("dolphinOpenProfileStudentMessagesOpenLabel")}
                          </label>
                          <DatetimeLocal30Input
                            id={`${idPrefix}-student-open`}
                            value={studentSendInput}
                            onChange={setStudentSendInput}
                            disabled={!allowed || busy}
                            variant="compact"
                            minuteMode="any"
                          />
                        </div>
                      </div>
                    </td>
                  ) : null}
                </tr>
              )}
            </tbody>
          </table>
        </div>
        )}

        {/* Student section is rendered in the form above when flat=true */}

        <div
          className={`space-y-3 ${
            flat
              ? "pt-2"
              : embeddedLessonLayout
                ? ""
                : alwaysLessonChatTabs
                  ? "border-t border-zinc-200 p-3 dark:border-zinc-700"
                  : "border-t border-zinc-200 p-4 dark:border-zinc-700"
          }`}
        >
          {alwaysLessonChatTabs ? lessonControlBar : null}

          {armedResume && !busy && !lessonAutoResumedRef.current ? (
            <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-800 dark:border-zinc-600 dark:bg-zinc-800/80 dark:text-zinc-100">
              <p className="font-semibold">
                {(armedResume.kind ??
                  (armedResume.inLesson ? "lesson" : "pretrial")) === "lesson"
                  ? t("dolphinOpenProfileLessonResumeBanner")
                  : t("dolphinOpenProfileResumeBanner")}
              </p>
              <p className="mt-1 text-zinc-600 dark:text-zinc-300">
                {SUBJECT_LABELS[armedResume.subject]} —{" "}
                {(armedResume.kind ??
                  (armedResume.inLesson ? "lesson" : "pretrial")) ===
                "pretrial" ? (
                  <>
                    {formatPlannedSend(
                      new Date(
                        armedResume.plannedStudentCatalogAt ??
                          new Date(armedResume.plannedTutorAt).getTime() -
                            10 * 60 * 1000,
                      ),
                      locale,
                    )}{" "}
                    →{" "}
                    {formatPlannedSend(
                      new Date(armedResume.plannedTutorAt),
                      locale,
                    )}{" "}
                    →{" "}
                    {formatPlannedSend(
                      new Date(armedResume.plannedStudentAt),
                      locale,
                    )}
                  </>
                ) : (
                  <>
                    {formatPlannedSend(
                      new Date(armedResume.plannedTutorAt),
                      locale,
                    )}{" "}
                    →{" "}
                    {formatPlannedSend(
                      new Date(armedResume.plannedStudentAt),
                      locale,
                    )}
                  </>
                )}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleResumeArmed()}
                  className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
                >
                  {t("dolphinOpenProfileResumeCta")}
                </button>
                <button
                  type="button"
                  onClick={dismissArmedResume}
                  className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-500 dark:text-zinc-100 dark:hover:bg-zinc-700/50"
                >
                  {t("dolphinOpenProfileResumeDismiss")}
                </button>
              </div>
            </div>
          ) : null}

          {busy && plannedLessonOpens && alwaysLessonChatTabs ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50/90 p-3 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100">
              <p className="font-semibold">
                {t("dolphinOpenProfileLessonPlannedOpensTitle").replace(
                  "{tz}",
                  dolphinScheduleTimeZoneLabel(),
                )}
              </p>
              <p className="mt-1">
                {t("dolphinOpenProfileLessonPlannedOpensBoth").replace(
                  "{time}",
                  formatPlannedSend(plannedLessonOpens.tutorAt, locale),
                )}
              </p>
              <p className="mt-1 text-amber-800/90 dark:text-amber-200/90">
                {t("dolphinOpenProfileLessonPlannedOpensMacClock").replace(
                  "{time}",
                  formatBrowserLocalTime(plannedLessonOpens.tutorAt, locale),
                )}
              </p>
              {lessonJoinCountdown ? (
                <p className="mt-1 font-medium text-amber-900 dark:text-amber-100">
                  {lessonJoinCountdown}
                </p>
              ) : null}
              <p className="mt-1 text-amber-800/90 dark:text-amber-200/90">
                {t("dolphinOpenProfileLessonPlannedOpensPairedNote")}
              </p>
              <p className="mt-1 text-amber-800/90 dark:text-amber-200/90">
                {t("dolphinOpenProfileLessonPlannedOpensKeepTab")}
              </p>
            </div>
          ) : null}

          {tutorStartError ? (
            <p className="text-xs text-red-600 dark:text-red-400">
              <span className="font-medium">
                {t("dolphinOpenProfileColumnTutor")}:
              </span>{" "}
              {tutorStartError}
            </p>
          ) : null}
          {studentStartError ? (
            <p className="text-xs text-red-600 dark:text-red-400">
              <span className="font-medium">
                {t("dolphinOpenProfileColumnStudent")}:
              </span>{" "}
              {studentStartError}
            </p>
          ) : null}

          {inLessonPreviewShown &&
          alwaysLessonChatTabs &&
          inLessonThread &&
          !inLessonLoading &&
          inLessonError === null ? (
            <div className="space-y-2 pt-1">
              <p className="text-center text-xs font-medium text-zinc-500 dark:text-zinc-400">
                {t("dolphinOpenProfileInLessonPreviewTitle")}
              </p>
              <PreplyInLessonThreadPreview messages={inLessonThread.messages} />
            </div>
          ) : null}

          {!alwaysLessonChatTabs ? lessonControlBar : null}

          {plannedPretrialPhases && !alwaysLessonChatTabs ? (
            <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-800/60">
              <div className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-0.5 tabular-nums">
                <span className="font-medium text-zinc-500 dark:text-zinc-400">
                  Student catalog
                </span>
                <span className="text-zinc-800 dark:text-zinc-200">
                  {formatPlannedSend(plannedPretrialPhases.catalogAt, locale)}
                </span>
                <span className="font-medium text-zinc-500 dark:text-zinc-400">
                  Tutor
                </span>
                <span className="text-zinc-800 dark:text-zinc-200">
                  {formatPlannedSend(plannedPretrialPhases.tutorAt, locale)}
                </span>
                <span className="font-medium text-zinc-500 dark:text-zinc-400">
                  Student message
                </span>
                <span className="text-zinc-800 dark:text-zinc-200">
                  {formatPlannedSend(plannedPretrialPhases.studentAt, locale)}
                </span>
              </div>
            </div>
          ) : null}

          {pairPreviewShown && pair && !alwaysLessonChatTabs ? (
            <div className="space-y-2 pt-1">
              <p className="text-center text-xs font-medium text-zinc-500 dark:text-zinc-400">
                {t("dolphinOpenProfilePretrialPreviewTitle")}
              </p>
              <PreplyPretrialPairPreview
                catalogText={pair.catalog}
                teacherText={pair.teacher}
                studentText={pair.student}
              />
            </div>
          ) : null}

          {wsTutor && wsStudent && wsTutor === wsStudent ? (
            <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-600 dark:bg-zinc-800/80">
              <code className="break-all text-xs text-zinc-800 dark:text-zinc-200">
                {wsTutor}
              </code>
            </div>
          ) : (
            <>
              {wsTutor ? (
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-600 dark:bg-zinc-800/80">
                  <p className="mb-1 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    {t("dolphinOpenProfileColumnTutor")}
                  </p>
                  <code className="break-all text-xs text-zinc-800 dark:text-zinc-200">
                    {wsTutor}
                  </code>
                </div>
              ) : null}
              {wsStudent ? (
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-600 dark:bg-zinc-800/80">
                  <p className="mb-1 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    {t("dolphinOpenProfileColumnStudent")}
                  </p>
                  <code className="break-all text-xs text-zinc-800 dark:text-zinc-200">
                    {wsStudent}
                  </code>
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
