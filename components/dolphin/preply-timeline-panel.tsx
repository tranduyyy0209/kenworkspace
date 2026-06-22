"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSyncedRef } from "@/hooks/use-synced-ref";
import { Loader2, GripVertical, Mail, RotateCcw, Shuffle } from "lucide-react";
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
  formatTimelineClock,
  mergePreplyTimelineDocument,
  parseTimelineClock,
  PREPLY_TIMELINE_PHASE_IDS,
  PREPLY_TIMELINE_FIXED_PROFILE_LABELS,
  PREPLY_TIMELINE_PROFILE_IDS,
  randomizePhaseProfileTimes,
  type PreplyTimelineDocument,
  type PreplyTimelinePhaseDefaults,
  type PreplyTimelinePhaseId,
  type PreplyTimelineProfileId,
} from "@/lib/dolphin/preply-timeline";
import { requestOpenMailLoginPopup } from "@/lib/mail-login-open";
import { BankCardPoolTrigger } from "@/components/dolphin/bank-card-pool-trigger";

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

const NowClock = memo(function NowClock({ locale }: { locale: Locale }) {
  const fmt = useMemo(
    () =>
      new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-GB", {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }),
    [locale],
  );
  const [nowText, setNowText] = useState(() => fmt.format(new Date()));

  useEffect(() => {
    const id = window.setInterval(() => setNowText(fmt.format(new Date())), 1000);
    return () => window.clearInterval(id);
  }, [fmt]);

  return (
    <p className="font-mono text-sm font-semibold tabular-nums text-zinc-800 dark:text-zinc-100">
      {nowText}
    </p>
  );
});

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

function rangeFieldKey(phaseId: PreplyTimelinePhaseId, edge: "start" | "end"): string {
  return `${phaseId}:${edge}`;
}

type SaveState = "idle" | "saving" | "saved" | "error";

export function PreplyTimelinePanel() {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const allowed =
    Boolean(user) && userHasPreplyFeatureAccess(user?.username);
  const phaseDefaults = useMemo(() => buildPhaseDefaults(t), [t]);
  const profileLabels = useMemo(
    () => ({ ...PREPLY_TIMELINE_FIXED_PROFILE_LABELS }),
    [],
  );
  const [doc, setDoc] = useState<PreplyTimelineDocument>(() =>
    defaultPreplyTimelineDocument(phaseDefaults, profileLabels),
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [rangeDrafts, setRangeDrafts] = useState<Record<string, string>>({});
  const [draggedPhaseId, setDraggedPhaseId] =
    useState<PreplyTimelinePhaseId | null>(null);
  const [dropOverPhaseId, setDropOverPhaseId] =
    useState<PreplyTimelinePhaseId | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hydratedRef = useRef(false);
  const phaseDefaultsRef = useSyncedRef(phaseDefaults);
  const profileLabelsRef = useSyncedRef(profileLabels);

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
      setLoadError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    void authFetch("/api/dolphin/preply-timeline", { cache: "no-store" })
      .then(async (res) => {
        const json = (await res.json().catch(() => null)) as
          | { ok: true; data: unknown | null }
          | { ok: false; reason?: string }
          | null;
        if (cancelled) return;
        if (!res.ok || !json?.ok) {
          const reason =
            json && "reason" in json && typeof json.reason === "string"
              ? json.reason
              : `HTTP ${res.status}`;
          setLoadError(reason);
          return;
        }
        setDoc(
          mergePreplyTimelineDocument(
            json.data,
            phaseDefaultsRef.current,
            profileLabelsRef.current,
          ),
        );
      })
      .catch(() => {
        if (!cancelled) setLoadError(t("preplyTimelineLoadFailed"));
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
  }, [allowed, t]);

  const profileLabelById = useMemo(() => {
    const map = { ...profileLabels };
    for (const profile of doc.profiles) {
      map[profile.id] = profile.label;
    }
    return map;
  }, [doc.profiles, profileLabels]);

  function profileLabel(id: PreplyTimelineProfileId): string {
    return profileLabelById[id];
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

  function updateProfileLabel(
    id: PreplyTimelineProfileId,
    label: string,
  ) {
    updateDoc((prev) => ({
      ...prev,
      profiles: prev.profiles.map((profile) =>
        profile.id === id ? { ...profile, label } : profile,
      ),
    }));
  }

  function reorderPhases(
    sourceId: PreplyTimelinePhaseId,
    targetId: PreplyTimelinePhaseId,
  ) {
    if (sourceId === targetId) return;
    updateDoc((prev) => {
      const sourceIdx = prev.phases.findIndex((phase) => phase.id === sourceId);
      const targetIdx = prev.phases.findIndex((phase) => phase.id === targetId);
      if (sourceIdx < 0 || targetIdx < 0) return prev;
      const phases = [...prev.phases];
      const [moved] = phases.splice(sourceIdx, 1);
      if (!moved) return prev;
      phases.splice(targetIdx, 0, moved);
      return { ...prev, phases };
    });
  }

  function handlePhaseDragStart(
    phaseId: PreplyTimelinePhaseId,
    e: React.DragEvent,
  ) {
    setDraggedPhaseId(phaseId);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", phaseId);
  }

  function handlePhaseDragOver(
    phaseId: PreplyTimelinePhaseId,
    e: React.DragEvent,
  ) {
    if (!draggedPhaseId || draggedPhaseId === phaseId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dropOverPhaseId !== phaseId) setDropOverPhaseId(phaseId);
  }

  function handlePhaseDrop(phaseId: PreplyTimelinePhaseId, e: React.DragEvent) {
    e.preventDefault();
    if (draggedPhaseId && draggedPhaseId !== phaseId) {
      reorderPhases(draggedPhaseId, phaseId);
    }
    setDraggedPhaseId(null);
    setDropOverPhaseId(null);
  }

  function handlePhaseDragEnd() {
    setDraggedPhaseId(null);
    setDropOverPhaseId(null);
  }

  function updatePhase(
    id: PreplyTimelinePhaseId,
    patch: Partial<
      Pick<
        import("@/lib/dolphin/preply-timeline").PreplyTimelinePhase,
        "title" | "rangeStart" | "rangeEnd"
      >
    >,
  ) {
    updateDoc((prev) => ({
      ...prev,
      phases: prev.phases.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  }

  function updatePhaseProfileTime(
    phaseId: PreplyTimelinePhaseId,
    profileId: PreplyTimelineProfileId,
    value: string,
  ) {
    updateDoc((prev) => ({
      ...prev,
      phases: prev.phases.map((p) =>
        p.id === phaseId
          ? {
              ...p,
              profileTimes: { ...p.profileTimes, [profileId]: value },
            }
          : p,
      ),
    }));
  }

  function rangeInputValue(
    phase: import("@/lib/dolphin/preply-timeline").PreplyTimelinePhase,
    edge: "start" | "end",
  ): string {
    const key = rangeFieldKey(phase.id, edge);
    if (key in rangeDrafts) return rangeDrafts[key]!;
    const hours = edge === "start" ? phase.rangeStart : phase.rangeEnd;
    return formatTimelineClock(hours);
  }

  function onRangeInputChange(
    phaseId: PreplyTimelinePhaseId,
    edge: "start" | "end",
    raw: string,
  ) {
    const key = rangeFieldKey(phaseId, edge);
    setRangeDrafts((prev) => ({ ...prev, [key]: raw }));
    const parsed = parseTimelineClock(raw);
    if (parsed !== null) {
      updatePhase(phaseId, edge === "start" ? { rangeStart: parsed } : { rangeEnd: parsed });
    }
  }

  function onRangeInputBlur(phaseId: PreplyTimelinePhaseId, edge: "start" | "end") {
    const key = rangeFieldKey(phaseId, edge);
    setRangeDrafts((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function randomizePhase(id: PreplyTimelinePhaseId) {
    updateDoc((prev) => ({
      ...prev,
      phases: prev.phases.map((p) =>
        p.id === id ? randomizePhaseProfileTimes(p) : p,
      ),
    }));
  }

  function resetTimeline() {
    updateDoc(() =>
      defaultPreplyTimelineDocument(phaseDefaultsRef.current, profileLabelsRef.current),
    );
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
        <NowClock locale={locale} />
      </div>

      <section className={DOLPHIN_TOOL_SECTION_CLASS}>
        <h2 className={`${DOLPHIN_TOOL_SECTION_TITLE_CLASS} mb-2`}>
          {t("preplyTimelineProfilesTitle")}
        </h2>
        <div className="grid gap-2 sm:grid-cols-3">
          {doc.profiles.map((profile) => (
            <div
              key={profile.id}
              className="rounded-lg border border-zinc-200/80 bg-zinc-50/80 px-3 py-2 dark:border-zinc-600/80 dark:bg-zinc-800/50"
            >
              <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400 dark:text-zinc-500">
                {t("preplyTimelineProfileSlot").replace(
                  "{slot}",
                  profile.id.toUpperCase(),
                )}
              </p>
              <Field
                label={t("preplyTimelineProfileLabel")}
                htmlFor={`timeline-profile-${profile.id}`}
                compact
                className="mt-1"
              >
                <input
                  id={`timeline-profile-${profile.id}`}
                  type="text"
                  value={profile.label}
                  onChange={(e) =>
                    updateProfileLabel(profile.id, e.target.value)
                  }
                  className={DOLPHIN_TOOL_COMPACT_MONO_CLASS}
                  disabled={loading}
                  maxLength={120}
                />
              </Field>
            </div>
          ))}
        </div>
      </section>

      <section className={DOLPHIN_TOOL_SECTION_CLASS}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h2 className={`${DOLPHIN_TOOL_SECTION_TITLE_CLASS} mb-0`}>
              {t("preplyTimelineTitle")}
            </h2>
            <button
              type="button"
              onClick={resetTimeline}
              disabled={loading}
              title={t("preplyTimelineResetHint")}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200/90 bg-white px-2.5 text-xs font-medium text-zinc-600 shadow-sm transition hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-800 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:border-zinc-500 dark:hover:bg-zinc-700 dark:hover:text-zinc-100"
              aria-label={t("preplyTimelineReset")}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              {t("preplyTimelineReset")}
            </button>
          </div>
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
          ) : loadError ? (
            <span className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {loadError}
            </span>
          ) : null}
        </div>

        <ol className="relative space-y-4 border-l border-zinc-200 pl-5 dark:border-zinc-600">
          {doc.phases.map((phase, index) => (
            <li
              key={phase.id}
              className={`relative ${index < doc.phases.length - 1 ? "pb-1" : ""} ${
                dropOverPhaseId === phase.id
                  ? "rounded-lg ring-2 ring-sky-400/70 ring-offset-2 ring-offset-white dark:ring-offset-zinc-900"
                  : ""
              } ${draggedPhaseId === phase.id ? "opacity-60" : ""}`}
              onDragOver={(e) => handlePhaseDragOver(phase.id, e)}
              onDrop={(e) => handlePhaseDrop(phase.id, e)}
              onDragLeave={() => {
                if (dropOverPhaseId === phase.id) setDropOverPhaseId(null);
              }}
            >
              <span
                className="absolute -left-[1.35rem] top-2 h-2.5 w-2.5 rounded-full border-2 border-white bg-zinc-900 ring-2 ring-zinc-200 dark:border-zinc-900 dark:bg-zinc-100 dark:ring-zinc-600"
                aria-hidden
              />
              <div className="flex gap-2 sm:gap-3">
                <div className="min-w-0 flex-1 space-y-2 rounded-lg border border-zinc-200/80 bg-white/80 p-3 dark:border-zinc-600/80 dark:bg-zinc-900/50">
                  <Field
                    label={t("preplyTimelineFieldTitle")}
                    htmlFor={`timeline-${phase.id}-title`}
                    compact
                  >
                    <input
                      id={`timeline-${phase.id}-title`}
                      type="text"
                      value={phase.title}
                      onChange={(e) =>
                        updatePhase(phase.id, { title: e.target.value })
                      }
                      className={DOLPHIN_TOOL_COMPACT_MONO_CLASS}
                      disabled={loading}
                      maxLength={500}
                    />
                  </Field>

                  <div className="grid gap-2 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
                    <Field
                      label={t("preplyTimelineFieldRangeFrom")}
                      htmlFor={`timeline-${phase.id}-from`}
                      compact
                    >
                      <input
                        id={`timeline-${phase.id}-from`}
                        type="text"
                        inputMode="numeric"
                        placeholder="HH:mm"
                        value={rangeInputValue(phase, "start")}
                        onChange={(e) =>
                          onRangeInputChange(phase.id, "start", e.target.value)
                        }
                        onBlur={() => onRangeInputBlur(phase.id, "start")}
                        className={`${DOLPHIN_TOOL_COMPACT_MONO_CLASS} text-center`}
                        disabled={loading}
                        maxLength={8}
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
                        type="text"
                        inputMode="numeric"
                        placeholder="HH:mm"
                        value={rangeInputValue(phase, "end")}
                        onChange={(e) =>
                          onRangeInputChange(phase.id, "end", e.target.value)
                        }
                        onBlur={() => onRangeInputBlur(phase.id, "end")}
                        className={`${DOLPHIN_TOOL_COMPACT_MONO_CLASS} text-center`}
                        disabled={loading}
                        maxLength={8}
                      />
                    </Field>
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {formatHourRange(phase.rangeStart, phase.rangeEnd)}
                  </p>

                  <div className="grid gap-1.5 sm:grid-cols-3">
                    {PREPLY_TIMELINE_PROFILE_IDS.map((profileId) => (
                      <Field
                        key={`${phase.id}-${profileId}`}
                        label={profileLabel(profileId)}
                        htmlFor={`timeline-${phase.id}-${profileId}-time`}
                        compact
                      >
                        <input
                          id={`timeline-${phase.id}-${profileId}-time`}
                          type="text"
                          inputMode="numeric"
                          placeholder="HH:mm"
                          value={phase.profileTimes[profileId]}
                          onChange={(e) =>
                            updatePhaseProfileTime(
                              phase.id,
                              profileId,
                              e.target.value,
                            )
                          }
                          className={`${DOLPHIN_TOOL_COMPACT_MONO_CLASS} text-center`}
                          disabled={loading}
                          maxLength={16}
                        />
                      </Field>
                    ))}
                  </div>
                </div>

                <div className="flex shrink-0 flex-col items-center gap-1.5">
                  <button
                    type="button"
                    draggable={!loading}
                    onDragStart={(e) => handlePhaseDragStart(phase.id, e)}
                    onDragEnd={handlePhaseDragEnd}
                    disabled={loading}
                    title={t("preplyTimelineDragHint")}
                    className="inline-flex h-9 w-9 cursor-grab items-center justify-center rounded-lg border border-zinc-200/90 bg-white text-zinc-500 shadow-sm transition hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-700 active:cursor-grabbing disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:border-zinc-500 dark:hover:bg-zinc-700 dark:hover:text-zinc-200"
                    aria-label={t("preplyTimelineDragHint")}
                  >
                    <GripVertical className="h-4 w-4" aria-hidden />
                  </button>
                  {phase.id === "mail_login" ? (
                    <button
                      type="button"
                      onClick={() => requestOpenMailLoginPopup()}
                      disabled={loading}
                      title={t("mailLoginFloatingOpen")}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200/90 bg-white text-sky-700 shadow-sm transition hover:border-sky-300 hover:bg-sky-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-sky-300 dark:hover:border-sky-500/50 dark:hover:bg-sky-950/40"
                      aria-label={t("mailLoginFloatingOpen")}
                    >
                      <Mail className="h-4 w-4" aria-hidden />
                    </button>
                  ) : null}
                  {phase.id === "book_1" ? (
                    <BankCardPoolTrigger variant="icon" disabled={loading} />
                  ) : null}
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
