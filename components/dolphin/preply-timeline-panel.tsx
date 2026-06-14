"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Shuffle } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import {
  DOLPHIN_TOOL_COMPACT_MONO_CLASS,
  DOLPHIN_TOOL_SECTION_CLASS,
  DOLPHIN_TOOL_SECTION_TITLE_CLASS,
  Field,
} from "@/components/dolphin/shared/field";
import { authFetch, useAuth } from "@/lib/auth-context";
import type { Locale, TranslationKey } from "@/lib/i18n";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";
import {
  defaultPreplyTimelineDocument,
  formatHourRange,
  mergePreplyTimelineDocument,
  PREPLY_TIMELINE_PHASE_IDS,
  PREPLY_TIMELINE_PROFILE_IDS,
  randomizePhaseProfileTimes,
  type PreplyTimelineDocument,
  type PreplyTimelinePhaseDefaults,
  type PreplyTimelinePhaseId,
  type PreplyTimelineProfileId,
} from "@/lib/dolphin/preply-timeline";

const TITLE_KEYS: Record<PreplyTimelinePhaseId, TranslationKey> = {
  mail_login: "preplyTimelinePhaseMailLogin",
  signup: "preplyTimelinePhaseSignup",
  book_1: "preplyTimelinePhaseBook1",
  book_2: "preplyTimelinePhaseBook2",
  tool_lesson_2_1: "preplyTimelinePhaseToolLesson2Round1",
  tool_lesson_2_2: "preplyTimelinePhaseToolLesson2Round2",
};

const TIME_KEYS: Record<PreplyTimelinePhaseId, TranslationKey> = {
  mail_login: "preplyTimelinePhaseMailLoginTime",
  signup: "preplyTimelinePhaseSignupTime",
  book_1: "preplyTimelinePhaseBook1Time",
  book_2: "preplyTimelinePhaseBook2Time",
  tool_lesson_2_1: "preplyTimelinePhaseToolLesson2Round1Time",
  tool_lesson_2_2: "preplyTimelinePhaseToolLesson2Round2Time",
};

function formatNowClock(locale: Locale, date: Date): string {
  return new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-GB", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

function buildPhaseDefaults(
  t: (key: TranslationKey) => string,
): PreplyTimelinePhaseDefaults {
  const out = {} as PreplyTimelinePhaseDefaults;
  for (const id of PREPLY_TIMELINE_PHASE_IDS) {
    const { start, end } = parseDefaultRange(t(TIME_KEYS[id]));
    out[id] = {
      title: t(TITLE_KEYS[id]),
      rangeStart: start,
      rangeEnd: end,
    };
  }
  return out;
}

function parseDefaultRange(text: string): { start: number; end: number } {
  const m = text.match(/(\d+(?:\.\d+)?)\s*h?\s*[–-]\s*(\d+(?:\.\d+)?)/i);
  if (!m) return { start: 0, end: 23 };
  return { start: Number.parseFloat(m[1]!), end: Number.parseFloat(m[2]!) };
}

function clampHour(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(23.99, Math.max(0, n));
}

type SaveState = "idle" | "saving" | "saved" | "error";

export function PreplyTimelinePanel() {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const allowed =
    Boolean(user) && userHasPreplyFeatureAccess(user?.username);
  const phaseDefaults = useMemo(() => buildPhaseDefaults(t), [t]);
  const profileLabels = useMemo(
    () => ({
      a: t("preplyTimelineProfileA"),
      b: t("preplyTimelineProfileB"),
      c: t("preplyTimelineProfileC"),
    }),
    [t],
  );
  const [doc, setDoc] = useState<PreplyTimelineDocument>(() =>
    defaultPreplyTimelineDocument(phaseDefaults, profileLabels),
  );
  const [now, setNow] = useState(() => new Date());
  const [loading, setLoading] = useState(true);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hydratedRef = useRef(false);
  const loadStartedRef = useRef(false);
  const phaseDefaultsRef = useRef(phaseDefaults);
  const profileLabelsRef = useRef(profileLabels);
  phaseDefaultsRef.current = phaseDefaults;
  profileLabelsRef.current = profileLabels;

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const persist = useCallback(async (next: PreplyTimelineDocument) => {
    const payload: PreplyTimelineDocument = {
      profiles: next.profiles.map((p) => ({ id: p.id, label: p.label })),
      phases: next.phases,
    };
    setSaveState("saving");
    try {
      const res = await authFetch("/api/dolphin/preply-timeline", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok: true }
        | { ok: false; reason?: string }
        | null;
      if (!res.ok || !json?.ok) {
        setSaveState("error");
        return;
      }
      setSaveState("saved");
      window.setTimeout(() => setSaveState("idle"), 1600);
    } catch {
      setSaveState("error");
    }
  }, []);

  const scheduleSave = useCallback(
    (next: PreplyTimelineDocument) => {
      if (!hydratedRef.current) return;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        void persist(next);
      }, 650);
    },
    [persist],
  );

  useEffect(() => {
    if (!allowed) {
      setLoading(false);
      return;
    }
    if (loadStartedRef.current) return;
    loadStartedRef.current = true;

    let cancelled = false;
    void authFetch("/api/dolphin/preply-timeline", { cache: "no-store" })
      .then(async (res) => {
        const json = (await res.json().catch(() => null)) as
          | { ok: true; data: unknown | null }
          | null;
        if (cancelled || !res.ok || !json?.ok) return;
        setDoc(
          mergePreplyTimelineDocument(
            json.data,
            phaseDefaultsRef.current,
            profileLabelsRef.current,
          ),
        );
      })
      .finally(() => {
        if (!cancelled) {
          hydratedRef.current = true;
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [allowed]);

  function profileLabel(id: PreplyTimelineProfileId): string {
    return doc.profiles.find((p) => p.id === id)?.label.trim() || id.toUpperCase();
  }

  if (!allowed) {
    return (
      <p className="text-sm text-zinc-500 dark:text-zinc-400">
        {t("dolphinOpenProfileForbiddenHint")}
      </p>
    );
  }

  function updateDoc(updater: (prev: PreplyTimelineDocument) => PreplyTimelineDocument) {
    setDoc((prev) => {
      const next = updater(prev);
      scheduleSave(next);
      return next;
    });
  }

  function updateProfileLabel(id: PreplyTimelineProfileId, label: string) {
    updateDoc((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) =>
        p.id === id ? { ...p, label } : p,
      ),
    }));
  }

  function updatePhase(
    id: PreplyTimelinePhaseId,
    patch: Partial<
      Pick<
        import("@/lib/dolphin/preply-timeline").PreplyTimelinePhase,
        "rangeStart" | "rangeEnd"
      >
    >,
  ) {
    updateDoc((prev) => ({
      ...prev,
      phases: prev.phases.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  }

  function randomizePhase(id: PreplyTimelinePhaseId) {
    updateDoc((prev) => ({
      ...prev,
      phases: prev.phases.map((p) =>
        p.id === id ? randomizePhaseProfileTimes(p) : p,
      ),
    }));
  }

  const saveLabel =
    saveState === "saving"
      ? t("preplyTimelineSaving")
      : saveState === "saved"
        ? t("preplyTimelineSaved")
        : saveState === "error"
          ? t("preplyTimelineSaveFailed")
          : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200/90 bg-white px-3 py-2.5 dark:border-zinc-600 dark:bg-zinc-900/80">
        <p className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
          {t("preplyTimelineNow")}
        </p>
        <p className="font-mono text-sm font-semibold tabular-nums text-zinc-800 dark:text-zinc-100">
          {formatNowClock(locale, now)}
        </p>
      </div>

      <section className={DOLPHIN_TOOL_SECTION_CLASS}>
        <h2 className={`${DOLPHIN_TOOL_SECTION_TITLE_CLASS} mb-2`}>
          {t("preplyTimelineProfilesTitle")}
        </h2>
        <div className="grid gap-2 sm:grid-cols-3">
          {PREPLY_TIMELINE_PROFILE_IDS.map((id) => (
            <Field
              key={id}
              label={t("preplyTimelineProfileSlot").replace(
                "{slot}",
                id.toUpperCase(),
              )}
              htmlFor={`timeline-profile-${id}`}
              compact
            >
              <input
                id={`timeline-profile-${id}`}
                type="text"
                value={doc.profiles.find((p) => p.id === id)?.label ?? ""}
                onChange={(e) => updateProfileLabel(id, e.target.value)}
                className={DOLPHIN_TOOL_COMPACT_MONO_CLASS}
                disabled={loading}
              />
            </Field>
          ))}
        </div>
      </section>

      <section className={DOLPHIN_TOOL_SECTION_CLASS}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className={`${DOLPHIN_TOOL_SECTION_TITLE_CLASS} mb-0`}>
            {t("preplyTimelineTitle")}
          </h2>
          {loading ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              {t("preplyTimelineLoading")}
            </span>
          ) : saveLabel ? (
            <span
              className={`text-xs font-medium ${
                saveState === "error"
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-zinc-500 dark:text-zinc-400"
              }`}
            >
              {saveLabel}
            </span>
          ) : null}
        </div>

        <ol className="relative space-y-4 border-l border-zinc-200 pl-5 dark:border-zinc-600">
          {doc.phases.map((phase, index) => (
            <li
              key={phase.id}
              className={`relative ${index < doc.phases.length - 1 ? "pb-1" : ""}`}
            >
              <span
                className="absolute -left-[1.35rem] top-2 h-2.5 w-2.5 rounded-full border-2 border-white bg-zinc-900 ring-2 ring-zinc-200 dark:border-zinc-900 dark:bg-zinc-100 dark:ring-zinc-600"
                aria-hidden
              />
              <div className="flex gap-2 sm:gap-3">
                <div className="min-w-0 flex-1 space-y-2 rounded-lg border border-zinc-200/80 bg-white/80 p-3 dark:border-zinc-600/80 dark:bg-zinc-900/50">
                  <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {t(TITLE_KEYS[phase.id])}
                  </h3>

                  <div className="grid gap-2 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
                    <Field
                      label={t("preplyTimelineFieldRangeFrom")}
                      htmlFor={`timeline-${phase.id}-from`}
                      compact
                    >
                      <input
                        id={`timeline-${phase.id}-from`}
                        type="number"
                        min={0}
                        max={23}
                        step={0.5}
                        value={phase.rangeStart}
                        onChange={(e) =>
                          updatePhase(phase.id, {
                            rangeStart: clampHour(Number(e.target.value)),
                          })
                        }
                        className={`${DOLPHIN_TOOL_COMPACT_MONO_CLASS} text-center`}
                        disabled={loading}
                      />
                    </Field>
                    <p className="hidden pb-2 text-center text-xs text-zinc-400 sm:block">
                      →
                    </p>
                    <Field
                      label={t("preplyTimelineFieldRangeTo")}
                      htmlFor={`timeline-${phase.id}-to`}
                      compact
                    >
                      <input
                        id={`timeline-${phase.id}-to`}
                        type="number"
                        min={0}
                        max={23}
                        step={0.5}
                        value={phase.rangeEnd}
                        onChange={(e) =>
                          updatePhase(phase.id, {
                            rangeEnd: clampHour(Number(e.target.value)),
                          })
                        }
                        className={`${DOLPHIN_TOOL_COMPACT_MONO_CLASS} text-center`}
                        disabled={loading}
                      />
                    </Field>
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {formatHourRange(phase.rangeStart, phase.rangeEnd)}
                  </p>

                  <div className="grid gap-1.5 sm:grid-cols-3">
                    {PREPLY_TIMELINE_PROFILE_IDS.map((profileId) => (
                      <div
                        key={`${phase.id}-${profileId}-${profileLabel(profileId)}`}
                        className="flex items-center justify-between gap-2 rounded-md bg-zinc-100/90 px-2 py-1.5 dark:bg-zinc-800/70"
                      >
                        <span className="truncate text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                          {profileLabel(profileId)}
                        </span>
                        <span className="shrink-0 font-mono text-xs tabular-nums text-zinc-800 dark:text-zinc-100">
                          {phase.profileTimes[profileId] || "—"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex shrink-0 items-center">
                  <button
                    type="button"
                    onClick={() => randomizePhase(phase.id)}
                    disabled={loading}
                    title={t("preplyTimelineRandomHint")}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200/90 bg-white text-zinc-700 shadow-sm transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:border-sky-500/50 dark:hover:bg-sky-950/40 dark:hover:text-sky-300"
                    aria-label={t("preplyTimelineRandom")}
                  >
                    <Shuffle className="h-4 w-4" aria-hidden />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
