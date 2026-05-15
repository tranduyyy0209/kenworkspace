"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-toastify";
import { Loader2 } from "lucide-react";
import { authFetch } from "@/lib/auth-context";
import { useI18n } from "@/components/i18n-provider";
import {
  SUBJECT_LABELS,
  SUBJECT_VALUES,
  type Subject,
} from "@/lib/preply-chat-scenario";
import {
  PreplyInLessonThreadPreview,
  PreplyPretrialPairPreview,
  type LessonLengthMode,
} from "@/components/preply-chat-pairs";
import {
  isPretrialScheduleFeasible,
  rollPretrialSendSchedule,
} from "@/lib/dolphin/pretrial-send-schedule";
import {
  PREPLY_HELLO_AUTOMATION_MAX_CHARS,
  normalizeMessageForPreplyComposer,
} from "@/lib/dolphin/preply-hello-composer-shared";
import { randomChance, randomPauseMs } from "@/lib/dolphin/human-random";
import type { Locale } from "@/lib/i18n";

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

type PretrialPair = { teacher: string; student: string };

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

const MAX_HASH_RING = 48;

/** Per-run typing sim flags (high entropy; avoids identical API payloads). */
function samplePreplyHelloTyping(): { typoSim: boolean; pasteSim: boolean } {
  return {
    typoSim: randomChance(0.76, 0.98),
    pasteSim: randomChance(0.7, 0.97),
  };
}

/** localStorage namespace so two panels on one page do not clobber each other. */
export type DolphinProfilePanelKeys = {
  ringKey: string;
  armedKey: string;
};

/** Same keys as the original single-panel build (resume / dedupe carry over). */
export const DOLPHIN_OPEN_PROFILE_LEGACY_KEYS: DolphinProfilePanelKeys = {
  ringKey: "kfc-preply-pretrial-hash-ring-v1",
  armedKey: "kfc-dolphin-open-profile-armed-v1",
};

export function dolphinProfilePanelKeys(
  suffix: string,
): DolphinProfilePanelKeys {
  return {
    ringKey: `kfc-preply-pretrial-hash-ring-${suffix}`,
    armedKey: `kfc-dolphin-open-profile-armed-${suffix}`,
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
    localStorage.setItem(
      ringKey,
      JSON.stringify(prev.slice(-MAX_HASH_RING)),
    );
  } catch {
    /* ignore */
  }
}

type ArmedV1 = {
  v: 1;
  tutorProfileId: string;
  studentProfileId: string;
  subject: Subject;
  lessonStartInput: string;
  pair: PretrialPair;
  plannedTutorAt: string;
  plannedStudentAt: string;
  tutorSent: boolean;
  typoSim: boolean;
  pasteSim: boolean;
  pretrialContentHash: string;
};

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
    if (o.v !== 1 || !o.pair?.teacher || !o.pair?.student) return null;
    return o;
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

type StartOk = { ok: true; profileId: string; wsEndpoint: string };
type StartErr = { ok: false; profileId: string; reason: string };

function formatPlannedSend(d: Date, locale: Locale): string {
  return d.toLocaleString(locale === "vi" ? "vi-VN" : "en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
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
    await new Promise<void>((r) =>
      setTimeout(r, randomPauseMs(0, 520)),
    );
  }
  return !isCancelled();
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

/** Default lesson start: local now + 1 hour (rounded to whole minutes). */
function defaultLessonDatetimeLocalPlusOneHour(): string {
  const d = new Date();
  d.setTime(d.getTime() + 60 * 60 * 1000);
  d.setSeconds(0, 0);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export type DolphinOpenProfilePairPanelProps = {
  keys: DolphinProfilePanelKeys;
  idPrefix: string;
  allowed: boolean;
  panelTitle: string;
  /**
   * When true: always run Preply home → lesson entry → Messages before pre-trial DM;
   * checkbox is hidden (used on Preply lesson chats page).
   */
  alwaysLessonChatTabs?: boolean;
};

export function DolphinOpenProfilePairPanel({
  keys,
  idPrefix,
  allowed,
  panelTitle,
  alwaysLessonChatTabs = false,
}: DolphinOpenProfilePairPanelProps) {
  const { t, locale } = useI18n();

  const [subject, setSubject] = useState<Subject>("english_general");
  const [lessonLength, setLessonLength] =
    useState<LessonLengthMode>("session_50");
  const [pair, setPair] = useState<PretrialPair | null>(null);
  const [pairLoading, setPairLoading] = useState(false);
  const [pairError, setPairError] = useState<string | null>(null);

  const [inLessonThread, setInLessonThread] = useState<InLessonThread | null>(
    null,
  );
  const [inLessonLoading, setInLessonLoading] = useState(false);
  const [inLessonError, setInLessonError] = useState<string | null>(null);
  const lastInLessonDepsRef = useRef<string>("");

  const [tutorProfileId, setTutorProfileId] = useState("");
  const [studentProfileId, setStudentProfileId] = useState("");
  const [busy, setBusy] = useState(false);
  const [wsTutor, setWsTutor] = useState<string | null>(null);
  const [wsStudent, setWsStudent] = useState<string | null>(null);
  const [tutorStartError, setTutorStartError] = useState<string | null>(null);
  const [studentStartError, setStudentStartError] = useState<string | null>(
    null,
  );
  /** Shown after Start: DM preview (tutor/teacher first, then student). */
  const [pairPreviewShown, setPairPreviewShown] = useState(false);
  /** `YYYY-MM-DDTHH:mm` for `<input type="datetime-local" />` (local). */
  const [lessonStartInput, setLessonStartInput] = useState(
    defaultLessonDatetimeLocalPlusOneHour,
  );
  /** Random “story” send times in the 5h window before lesson; set when Start is pressed. */
  const [plannedSend, setPlannedSend] = useState<{
    tutorAt: Date;
    studentAt: Date;
  } | null>(null);

  /** When `alwaysLessonChatTabs`, lesson+Messages flow is always on (no checkbox). */
  const [openLessonChatTabs, setOpenLessonChatTabs] = useState(true);
  const lessonFlowEnabled = alwaysLessonChatTabs || openLessonChatTabs;

  const [armedResume, setArmedResume] = useState<ArmedV1 | null>(null);
  const pairContentHashRef = useRef<string | null>(null);

  /** Bump to cancel in-flight waits when subject or lesson time changes. */
  const scheduleGenRef = useRef(0);
  const prevLessonStartInputRef = useRef<string | null>(null);

  useEffect(() => {
    if (!allowed || alwaysLessonChatTabs) return;
    const a = loadArmedKeys(keys.armedKey);
    if (
      a &&
      new Date(a.plannedStudentAt).getTime() > Date.now() + 8_000
    ) {
      setArmedResume(a);
    }
  }, [allowed, keys.armedKey, alwaysLessonChatTabs]);

  useEffect(() => {
    if (alwaysLessonChatTabs) return;
    scheduleGenRef.current += 1;
    setPlannedSend(null);
    if (
      prevLessonStartInputRef.current !== null &&
      prevLessonStartInputRef.current !== lessonStartInput
    ) {
      clearArmedKeys(keys.armedKey);
      setArmedResume(null);
    }
    prevLessonStartInputRef.current = lessonStartInput;
  }, [lessonStartInput, keys.armedKey, alwaysLessonChatTabs]);

  const parsedLessonStart = useMemo(() => {
    const d = new Date(lessonStartInput);
    if (Number.isNaN(d.getTime())) return null;
    return d;
  }, [lessonStartInput]);

  const scheduleFeasible =
    alwaysLessonChatTabs ||
    (parsedLessonStart !== null &&
      isPretrialScheduleFeasible(parsedLessonStart));

  const pretrialMessagesWithinAutomationLimit =
    pair !== null &&
    normalizeMessageForPreplyComposer(pair.teacher).length <=
      PREPLY_HELLO_AUTOMATION_MAX_CHARS &&
    normalizeMessageForPreplyComposer(pair.student).length <=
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
    setPlannedSend(null);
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
          }),
        });
        const raw = (await res.json().catch(() => null)) as
          | {
              messages?: { role: string; text: string }[];
              error?: string;
              pretrialContentHash?: string;
            }
          | null;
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
        if (!teacher || !student) {
          if (!cancelled) setPairError("Invalid response");
          return;
        }
        if (!cancelled) {
          setPair({ teacher, student });
          pairContentHashRef.current =
            typeof raw?.pretrialContentHash === "string"
              ? raw.pretrialContentHash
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
    if (lastInLessonDepsRef.current !== depKey) {
      scheduleGenRef.current += 1;
      lastInLessonDepsRef.current = depKey;
    }
    const ac = new AbortController();
    let cancelled = false;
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
        const raw = (await res.json().catch(() => null)) as
          | {
              messages?: { role: string; text: string; atSec?: number }[];
              durationSec?: number;
              error?: string;
            }
          | null;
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
  }, [subject, lessonLength, allowed, alwaysLessonChatTabs]);

  const automationMessagesReady = alwaysLessonChatTabs
    ? lessonAutomationReady
    : !pairLoading && pair !== null && pairError === null;

  const messagesWithinAutomationCharLimit = alwaysLessonChatTabs
    ? inLessonCharsOk && inLessonThread !== null
    : pretrialMessagesWithinAutomationLimit;

  type PostStartInLesson = {
    bubbles: { atSec: number; text: string }[];
    durationSec: number;
    anchorMs: number;
  };

  async function postStart(
    profileId: string,
    preplyHelloMessage: string,
    typing: { typoSim: boolean; pasteSim: boolean },
    lessonEntryRole: "tutor" | "student",
    inLesson?: PostStartInLesson,
  ): Promise<StartOk | StartErr> {
    await new Promise<void>((r) =>
      setTimeout(r, randomPauseMs(80, 1_400)),
    );
    const preplyLocale = locale === "vi" ? "vi" : "en";
    const useInLesson = Boolean(inLesson?.bubbles.length);
    const res = await authFetch("/api/dolphin/start-profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        profileId,
        openRecentPreplyHello: true,
        preplyHelloMessage: useInLesson ? "." : preplyHelloMessage,
        ...(typing.typoSim ? { preplyHelloTypingTypoSim: true } : {}),
        ...(typing.pasteSim ? { preplyHelloTypingPasteSim: true } : {}),
        ...(lessonFlowEnabled
          ? { preplyLessonEntryRole: lessonEntryRole, preplyLocale }
          : {}),
        ...(useInLesson && inLesson
          ? {
              preplyInLessonBubbles: inLesson.bubbles,
              preplyLessonDurationSec: inLesson.durationSec,
              preplyLessonTimelineAnchorMs: inLesson.anchorMs,
            }
          : {}),
      }),
    });
    return (await res.json()) as StartOk | StartErr;
  }

  type ScheduleMode = "fresh" | "resume";

  async function runScheduleCore(args: {
    mode: ScheduleMode;
    tid: string;
    sid: string;
    rolled: { tutorAt: Date; studentAt: Date };
    pairSnap: PretrialPair;
    myGen: number;
    contentHash: string | null;
    tutorAlreadySent: boolean;
  }): Promise<void> {
    const {
      mode,
      tid,
      sid,
      rolled,
      pairSnap,
      myGen,
      contentHash,
      tutorAlreadySent,
    } = args;
    const isCancelled = () => scheduleGenRef.current !== myGen;

    setBusy(true);
    setWsTutor(null);
    setWsStudent(null);
    setTutorStartError(null);
    setStudentStartError(null);
    setPairPreviewShown(!alwaysLessonChatTabs);

    if (mode === "fresh" && contentHash) {
      pushHashToRingKeys(keys.ringKey, contentHash);
    }

    if (mode === "fresh" && !alwaysLessonChatTabs) {
      const typingArm = samplePreplyHelloTyping();
      saveArmedKeys(keys.armedKey, {
        v: 1,
        tutorProfileId: tid,
        studentProfileId: sid,
        subject,
        lessonStartInput,
        pair: pairSnap,
        plannedTutorAt: rolled.tutorAt.toISOString(),
        plannedStudentAt: rolled.studentAt.toISOString(),
        tutorSent: tutorAlreadySent,
        typoSim: typingArm.typoSim,
        pasteSim: typingArm.pasteSim,
        pretrialContentHash: contentHash ?? "",
      });
    }

    try {
      if (alwaysLessonChatTabs && !inLessonThread) {
        toast.error(t("dolphinOpenProfileStartNeedsInLessonChat"));
        return;
      }

      const anchorMs = Date.now();
      const ilThread = alwaysLessonChatTabs ? inLessonThread : null;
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

      const usePairedInLesson =
        Boolean(alwaysLessonChatTabs) &&
        ilThread !== null &&
        (tutorInLesson?.bubbles.length ?? 0) > 0 &&
        (studentInLesson?.bubbles.length ?? 0) > 0;

      if (usePairedInLesson && !tutorAlreadySent) {
        if (Date.now() < rolled.tutorAt.getTime()) {
          if (!(await waitUntil(rolled.tutorAt, isCancelled))) {
            return;
          }
        }
        await new Promise<void>((r) =>
          setTimeout(r, randomPauseMs(120, 2_200)),
        );
        const typingPair = samplePreplyHelloTyping();
        const timeline = ilThread.messages.map((m) => ({
          role: m.role,
          atSec: typeof m.atSec === "number" ? m.atSec : 0,
          text: m.text,
        }));
        const pairHttp = await authFetch("/api/dolphin/start-preply-lesson-pair", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tutorProfileId: tid,
            studentProfileId: sid,
            preplyLocale: locale === "vi" ? "vi" : "en",
            ...(typingPair.typoSim ? { preplyHelloTypingTypoSim: true } : {}),
            ...(typingPair.pasteSim ? { preplyHelloTypingPasteSim: true } : {}),
            preplyInLessonTimeline: timeline,
            preplyLessonDurationSec: ilThread.durationSec,
            preplyLessonTimelineAnchorMs: anchorMs,
          }),
        });
        const pairJson = (await pairHttp.json().catch(() => null)) as
          | {
              ok: true;
              tutorWsEndpoint: string;
              studentWsEndpoint: string;
              cdpReleasedAfterAutomation?: boolean;
            }
          | { ok: false; reason?: string }
          | null;
        if (!pairHttp.ok || !pairJson || !pairJson.ok) {
          const reason =
            pairJson && "reason" in pairJson && typeof pairJson.reason === "string"
              ? pairJson.reason
              : t("dolphinOpenProfileFailed");
          setTutorStartError(reason);
          toast.error(reason);
          return;
        }
        if (pairJson.cdpReleasedAfterAutomation) {
          setWsTutor(null);
          setWsStudent(null);
        } else {
          setWsTutor(pairJson.tutorWsEndpoint);
          setWsStudent(pairJson.studentWsEndpoint);
        }
        toast.success(t("dolphinOpenProfileSuccessBoth"));
        clearArmedKeys(keys.armedKey);
        setArmedResume(null);
        return;
      }

      if (!tutorAlreadySent) {
        if (Date.now() < rolled.tutorAt.getTime()) {
          if (!(await waitUntil(rolled.tutorAt, isCancelled))) {
            return;
          }
        }
        await new Promise<void>((r) =>
          setTimeout(r, randomPauseMs(120, 2_200)),
        );
        const typingTutor = samplePreplyHelloTyping();
        const tutorRes = await postStart(
          tid,
          pairSnap.teacher,
          typingTutor,
          "tutor",
          tutorInLesson,
        );
        if (!tutorRes.ok) {
          setTutorStartError(tutorRes.reason || t("dolphinOpenProfileFailed"));
          toast.error(tutorRes.reason || t("dolphinOpenProfileFailed"));
          return;
        }
        setWsTutor(tutorRes.wsEndpoint);
        if (!alwaysLessonChatTabs) {
          saveArmedKeys(keys.armedKey, {
            v: 1,
            tutorProfileId: tid,
            studentProfileId: sid,
            subject,
            lessonStartInput,
            pair: pairSnap,
            plannedTutorAt: rolled.tutorAt.toISOString(),
            plannedStudentAt: rolled.studentAt.toISOString(),
            tutorSent: true,
            typoSim: typingTutor.typoSim,
            pasteSim: typingTutor.pasteSim,
            pretrialContentHash: contentHash ?? "",
          });
        }
        try {
          const stopRes = await authFetch("/api/dolphin/stop-profile", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ profileId: tid }),
          });
          const stopJson = (await stopRes.json().catch(() => null)) as
            | { ok?: boolean; reason?: string }
            | null;
          if (!stopRes.ok) {
            toast.warning(
              stopJson?.reason || t("dolphinStopProfileBetweenWarn"),
            );
          }
          await new Promise<void>((r) =>
            setTimeout(r, randomPauseMs(1_400, 3_200)),
          );
        } catch {
          toast.warning(t("dolphinStopProfileBetweenWarn"));
        }
      }

      if (Date.now() < rolled.studentAt.getTime()) {
        if (!(await waitUntil(rolled.studentAt, isCancelled))) {
          return;
        }
      }

      await new Promise<void>((r) =>
        setTimeout(r, randomPauseMs(100, 2_400)),
      );
      const typingStudent = samplePreplyHelloTyping();
      const studentRes = await postStart(
        sid,
        pairSnap.student,
        typingStudent,
        "student",
        studentInLesson,
      );
      if (!studentRes.ok) {
        setStudentStartError(
          studentRes.reason || t("dolphinOpenProfileFailed"),
        );
        toast.error(t("dolphinOpenProfileSuccessPartial"));
        return;
      }
      setWsStudent(studentRes.wsEndpoint);
      toast.success(t("dolphinOpenProfileSuccessBoth"));
      clearArmedKeys(keys.armedKey);
      setArmedResume(null);
    } catch {
      toast.error(t("dolphinOpenProfileNetworkError"));
    } finally {
      setBusy(false);
    }
  }

  function dismissArmedResume() {
    clearArmedKeys(keys.armedKey);
    setArmedResume(null);
  }

  async function handleResumeArmed() {
    const snap = armedResume ?? loadArmedKeys(keys.armedKey);
    if (!snap) return;
    if (new Date(snap.plannedStudentAt).getTime() <= Date.now()) {
      toast.error(t("dolphinOpenProfileResumeExpired"));
      dismissArmedResume();
      return;
    }
    if (snap.subject !== subject) {
      toast.error(t("dolphinOpenProfileResumeSubjectMismatch"));
      return;
    }
    setTutorProfileId(snap.tutorProfileId);
    setStudentProfileId(snap.studentProfileId);
    setLessonStartInput(snap.lessonStartInput);
    setPair(snap.pair);
    setPlannedSend({
      tutorAt: new Date(snap.plannedTutorAt),
      studentAt: new Date(snap.plannedStudentAt),
    });
    const rolled = {
      tutorAt: new Date(snap.plannedTutorAt),
      studentAt: new Date(snap.plannedStudentAt),
    };
    const myGen = scheduleGenRef.current;
    pairContentHashRef.current = snap.pretrialContentHash || null;

    await runScheduleCore({
      mode: "resume",
      tid: snap.tutorProfileId.trim(),
      sid: snap.studentProfileId.trim(),
      rolled,
      pairSnap: snap.pair,
      myGen,
      contentHash: snap.pretrialContentHash || null,
      tutorAlreadySent: snap.tutorSent,
    });
  }

  /**
   * Invariant: tutor `postStart` (Preply hello) is awaited before student
   * `postStart` — never both profiles on the same wall-clock beat for one run.
   */
  async function handleStartBoth() {
    if (!allowed) return;
    const tid = tutorProfileId.trim();
    const sid = studentProfileId.trim();
    if (!tid || !sid) {
      toast.error(t("dolphinOpenProfileNeedBothIds"));
      return;
    }
    if (alwaysLessonChatTabs) {
      if (!lessonAutomationReady || !inLessonThread) {
        toast.error(t("dolphinOpenProfileStartNeedsInLessonChat"));
        return;
      }
    } else {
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

    let rolled: { tutorAt: Date; studentAt: Date };
    if (alwaysLessonChatTabs) {
      const past = new Date(0);
      rolled = { tutorAt: past, studentAt: past };
      setPlannedSend(null);
    } else {
      try {
        const lessonStart = new Date(lessonStartInput);
        if (Number.isNaN(lessonStart.getTime())) {
          toast.error(t("dolphinOpenProfileInvalidLessonStart"));
          return;
        }
        if (!isPretrialScheduleFeasible(lessonStart)) {
          toast.error(t("dolphinOpenProfileLessonStartNotFeasible"));
          return;
        }
        rolled = rollPretrialSendSchedule(lessonStart);
        setPlannedSend(rolled);
      } catch {
        toast.error(t("dolphinOpenProfileFailed"));
        return;
      }
    }

    const myGen = scheduleGenRef.current;
    const pairSnap = alwaysLessonChatTabs
      ? { teacher: "", student: "" }
      : pair!;

    await runScheduleCore({
      mode: "fresh",
      tid,
      sid,
      rolled,
      pairSnap,
      myGen,
      contentHash: pairContentHashRef.current,
      tutorAlreadySent: false,
    });
  }

  const inputClass =
    "w-full min-w-0 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none ring-zinc-400/30 placeholder:text-zinc-400 focus:border-zinc-400 focus:ring-2 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-zinc-500";

  const showPretrialScheduleUi = !alwaysLessonChatTabs;
  const tableColSpan = showPretrialScheduleUi ? 3 : 2;

  return (
    <section
      {...(alwaysLessonChatTabs
        ? { "aria-labelledby": "preply-chats-main-heading" }
        : { "aria-labelledby": `${idPrefix}-heading` })}
      className="scroll-mt-4"
    >
      {!alwaysLessonChatTabs ? (
        <h2
          id={`${idPrefix}-heading`}
          className="mb-3 text-sm font-semibold tracking-tight text-zinc-800 dark:text-zinc-200"
        >
          {panelTitle}
        </h2>
      ) : null}
      <div
        id={`${idPrefix}-card`}
        className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-700 dark:bg-zinc-900"
      >
        {alwaysLessonChatTabs ? (
          <>
            <div className="border-b border-zinc-200 px-4 pb-4 pt-5 text-center dark:border-zinc-700">
              <h1
                id="preply-chats-main-heading"
                className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50"
              >
                {t("preplyChats")}
              </h1>
            </div>
            <div className="divide-y divide-zinc-200 dark:divide-zinc-700">
            <div className="space-y-2 p-4">
              <label
                htmlFor={`${idPrefix}-subject`}
                className="text-sm font-medium text-zinc-700 dark:text-zinc-300"
              >
                {t("dolphinOpenProfileSubjectLabel")}
              </label>
              <select
                id={`${idPrefix}-subject`}
                value={subject}
                onChange={(e) =>
                  setSubject(e.target.value as Subject)
                }
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 shadow-sm transition focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-zinc-300 dark:focus:ring-zinc-300/20"
              >
                {SUBJECT_VALUES.map((value) => (
                  <option key={value} value={value}>
                    {SUBJECT_DROPDOWN_LABELS[value] ??
                      SUBJECT_LABELS[value]}
                  </option>
                ))}
              </select>
              {inLessonLoading ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t("dolphinOpenProfileInLessonLoadingHint")}
                </p>
              ) : null}
              {inLessonError ? (
                <p className="text-xs text-red-600 dark:text-red-400">
                  {t("dolphinOpenProfileInLessonLoadError")}
                </p>
              ) : null}
            </div>
            <div className="space-y-2 p-4">
              <label
                htmlFor={`${idPrefix}-id-tutor`}
                className="text-sm font-medium text-zinc-700 dark:text-zinc-300"
              >
                {t("dolphinOpenProfileColumnTutor")}
              </label>
              <input
                id={`${idPrefix}-id-tutor`}
                type="text"
                autoComplete="off"
                value={tutorProfileId}
                onChange={(e) => setTutorProfileId(e.target.value)}
                placeholder={t("dolphinOpenProfileIdPlaceholder")}
                disabled={!allowed}
                className={inputClass}
              />
            </div>
            <div className="space-y-2 p-4">
              <label
                htmlFor={`${idPrefix}-id-student`}
                className="text-sm font-medium text-zinc-700 dark:text-zinc-300"
              >
                {t("dolphinOpenProfileColumnStudent")}
              </label>
              <input
                id={`${idPrefix}-id-student`}
                type="text"
                autoComplete="off"
                value={studentProfileId}
                onChange={(e) => setStudentProfileId(e.target.value)}
                placeholder={t("dolphinOpenProfileIdPlaceholder")}
                disabled={!allowed}
                className={inputClass}
              />
            </div>
            </div>
          </>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[320px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800/80">
                  <th
                    scope="col"
                    className="w-[28%] max-w-[140px] whitespace-nowrap px-4 py-3 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400"
                  >
                    {t("dolphinOpenProfileTableRole")}
                  </th>
                  <th
                    scope="col"
                    className="min-w-[8rem] px-4 py-3 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400"
                  >
                    {t("dolphinOpenProfileIdLabel")}
                  </th>
                  {showPretrialScheduleUi ? (
                    <th
                      scope="col"
                      className="min-w-[10.5rem] whitespace-normal px-4 py-3 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400"
                    >
                      {t("dolphinOpenProfilePlannedSendColumn")}
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-700">
                <tr className="bg-zinc-50/90 dark:bg-zinc-800/50">
                  <td colSpan={tableColSpan} className="px-4 py-3 align-middle">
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
                    {showPretrialScheduleUi ? (
                      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                        <label
                          htmlFor={`${idPrefix}-lesson-datetime`}
                          className="shrink-0 text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-300"
                        >
                          {t("dolphinOpenProfileLessonStartLabel")}
                        </label>
                        <input
                          id={`${idPrefix}-lesson-datetime`}
                          type="datetime-local"
                          value={lessonStartInput}
                          onChange={(e) => setLessonStartInput(e.target.value)}
                          className="w-full max-w-[min(100%,20rem)] rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 shadow-sm dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
                        />
                      </div>
                    ) : null}
                    {pairLoading ? (
                      <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                        {t("dolphinOpenProfilePairLoadingHint")}
                      </p>
                    ) : null}
                    {pairError ? (
                      <p className="mt-2 text-xs text-red-600 dark:text-red-400">
                        {t("dolphinOpenProfilePairLoadError")}
                      </p>
                    ) : null}
                  </td>
                </tr>
                <tr>
                  <td className="whitespace-nowrap px-4 py-3 font-medium text-zinc-800 dark:text-zinc-200">
                    {t("dolphinOpenProfileColumnTutor")}
                  </td>
                  <td className="px-4 py-3">
                    <input
                      id={`${idPrefix}-id-tutor`}
                      type="text"
                      autoComplete="off"
                      value={tutorProfileId}
                      onChange={(e) => setTutorProfileId(e.target.value)}
                      placeholder={t("dolphinOpenProfileIdPlaceholder")}
                      disabled={!allowed}
                      className={inputClass}
                    />
                  </td>
                  {showPretrialScheduleUi ? (
                    <td className="px-4 py-3 align-top text-xs leading-snug text-zinc-600 tabular-nums dark:text-zinc-300">
                      {plannedSend
                        ? formatPlannedSend(plannedSend.tutorAt, locale)
                        : "—"}
                    </td>
                  ) : null}
                </tr>
                <tr>
                  <td className="whitespace-nowrap px-4 py-3 font-medium text-zinc-800 dark:text-zinc-200">
                    {t("dolphinOpenProfileColumnStudent")}
                  </td>
                  <td className="px-4 py-3">
                    <input
                      id={`${idPrefix}-id-student`}
                      type="text"
                      autoComplete="off"
                      value={studentProfileId}
                      onChange={(e) => setStudentProfileId(e.target.value)}
                      placeholder={t("dolphinOpenProfileIdPlaceholder")}
                      disabled={!allowed}
                      className={inputClass}
                    />
                  </td>
                  {showPretrialScheduleUi ? (
                    <td className="px-4 py-3 align-top text-xs leading-snug text-zinc-600 tabular-nums dark:text-zinc-300">
                      {plannedSend
                        ? formatPlannedSend(plannedSend.studentAt, locale)
                        : "—"}
                    </td>
                  ) : null}
                </tr>
              </tbody>
            </table>
          </div>
        )}

          <div className="space-y-3 border-t border-zinc-200 p-4 dark:border-zinc-700">
            {armedResume && !busy && showPretrialScheduleUi ? (
              <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-800 dark:border-zinc-600 dark:bg-zinc-800/80 dark:text-zinc-100">
                <p className="font-semibold">
                  {t("dolphinOpenProfileResumeBanner")}
                </p>
                <p className="mt-1 text-zinc-600 dark:text-zinc-300">
                  {SUBJECT_LABELS[armedResume.subject]} —{" "}
                  {formatPlannedSend(
                    new Date(armedResume.plannedStudentAt),
                    locale,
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

            {tutorStartError ? (
              <div className="space-y-1">
                <p className="text-xs text-red-600 dark:text-red-400">
                  <span className="font-medium">
                    {t("dolphinOpenProfileColumnTutor")}:
                  </span>{" "}
                  {tutorStartError}
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t("dolphinOpenProfileStudentSkippedAfterTutorFail")}
                </p>
              </div>
            ) : null}
            {studentStartError ? (
              <p className="text-xs text-red-600 dark:text-red-400">
                <span className="font-medium">
                  {t("dolphinOpenProfileColumnStudent")}:
                </span>{" "}
                {studentStartError}
              </p>
            ) : null}

            {alwaysLessonChatTabs ? (
              <div className="space-y-2">
                <label
                  htmlFor={`${idPrefix}-lesson-length`}
                  className="text-sm font-medium text-zinc-700 dark:text-zinc-300"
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
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 shadow-sm transition focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-zinc-300 dark:focus:ring-zinc-300/20"
                >
                  <option value="trial_25">{t("preplyChatLenTrial25")}</option>
                  <option value="session_50">
                    {t("preplyChatLenSession50")}
                  </option>
                  <option value="session_110">
                    {t("preplyChatLenSession110")}
                  </option>
                </select>
                {inLessonThread && !inLessonLoading && inLessonError === null ? (
                  <div className="space-y-2 pt-1">
                    <p className="text-center text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      {t("dolphinOpenProfileInLessonPreviewTitle")}
                    </p>
                    <PreplyInLessonThreadPreview
                      messages={inLessonThread.messages}
                    />
                  </div>
                ) : null}
              </div>
            ) : null}

            {!alwaysLessonChatTabs ? (
              <label className="flex cursor-pointer items-start gap-2.5 text-xs text-zinc-700 dark:text-zinc-300">
                <input
                  id={`${idPrefix}-lesson-chat-tabs`}
                  type="checkbox"
                  checked={openLessonChatTabs}
                  onChange={(e) => setOpenLessonChatTabs(e.target.checked)}
                  disabled={busy || !allowed}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-zinc-300 text-zinc-900 focus:ring-zinc-500 dark:border-zinc-500 dark:bg-zinc-900 dark:focus:ring-zinc-400"
                />
                <span>
                  <span className="font-medium text-zinc-900 dark:text-zinc-100">
                    {t("dolphinOpenProfileLessonChatTabs")}
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">
                    {t("dolphinOpenProfileLessonChatTabsHint")}
                  </span>
                </span>
              </label>
            ) : null}

            <button
              type="button"
              onClick={() => void handleStartBoth()}
              disabled={
                busy ||
                !allowed ||
                !automationMessagesReady ||
                (alwaysLessonChatTabs ? inLessonLoading : pairLoading) ||
                !scheduleFeasible ||
                !messagesWithinAutomationCharLimit
              }
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : null}
              {t("dolphinOpenProfileSubmit")}
            </button>

            {pairPreviewShown && pair && !alwaysLessonChatTabs ? (
              <div className="space-y-2 pt-1">
                <p className="text-center text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  {t("dolphinOpenProfilePretrialPreviewTitle")}
                </p>
                <PreplyPretrialPairPreview
                  teacherText={pair.teacher}
                  studentText={pair.student}
                />
              </div>
            ) : null}

            {wsTutor && wsStudent && wsTutor === wsStudent ? (
              <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-600 dark:bg-zinc-800/80">
                <p className="mb-1 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  {t("preplyChatSameWsHint")}
                </p>
                <code className="break-all text-xs text-zinc-800 dark:text-zinc-200">
                  {wsTutor}
                </code>
              </div>
            ) : (
              <>
                {wsTutor ? (
                  <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-600 dark:bg-zinc-800/80">
                    <p className="mb-1 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      {t("dolphinOpenProfileColumnTutor")} —{" "}
                      {t("dolphinOpenProfileWsHint")}
                    </p>
                    <code className="break-all text-xs text-zinc-800 dark:text-zinc-200">
                      {wsTutor}
                    </code>
                  </div>
                ) : null}
                {wsStudent ? (
                  <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-600 dark:bg-zinc-800/80">
                    <p className="mb-1 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      {t("dolphinOpenProfileColumnStudent")} —{" "}
                      {t("dolphinOpenProfileWsHint")}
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
