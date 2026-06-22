import { z } from "zod";

export const PREPLY_TIMELINE_PROFILE_IDS = ["a", "b", "c"] as const;
export type PreplyTimelineProfileId = (typeof PREPLY_TIMELINE_PROFILE_IDS)[number];

export const PREPLY_TIMELINE_PHASE_IDS = [
  "mail_login",
  "signup",
  "book_1",
  "book_2",
  "tool_lesson_2_1",
  "tool_lesson_2_2",
] as const;

export type PreplyTimelinePhaseId = (typeof PREPLY_TIMELINE_PHASE_IDS)[number];

export type PreplyTimelineProfile = {
  id: PreplyTimelineProfileId;
  label: string;
};

export type PreplyTimelineProfileTimes = Record<PreplyTimelineProfileId, string>;

export type PreplyTimelinePhase = {
  id: PreplyTimelinePhaseId;
  title: string;
  rangeStart: number;
  rangeEnd: number;
  profileTimes: PreplyTimelineProfileTimes;
};

export type PreplyTimelineDocument = {
  profiles: PreplyTimelineProfile[];
  phases: PreplyTimelinePhase[];
};

const profileSchema = z.object({
  id: z.enum(PREPLY_TIMELINE_PROFILE_IDS),
  label: z.string().max(120),
});

const phaseSchema = z.object({
  id: z.enum(PREPLY_TIMELINE_PHASE_IDS),
  title: z.string().max(500),
  rangeStart: z.number().min(0).max(23.99),
  rangeEnd: z.number().min(0).max(23.99),
  profileTimes: z.object({
    a: z.string().max(16),
    b: z.string().max(16),
    c: z.string().max(16),
  }),
});

export const preplyTimelineDocumentSchema = z.object({
  profiles: z.array(profileSchema).length(3),
  phases: z.array(phaseSchema).length(6),
});

/** @deprecated Legacy row shape before profiles + range hours. */
const legacyPhaseSchema = z.object({
  id: z.enum(PREPLY_TIMELINE_PHASE_IDS),
  title: z.string(),
  timeRange: z.string().optional(),
  rangeStart: z.number().optional(),
  rangeEnd: z.number().optional(),
  detail: z.string().optional(),
  profileTimes: phaseSchema.shape.profileTimes.optional(),
});

export type PreplyTimelinePhaseDefaults = Record<
  PreplyTimelinePhaseId,
  { title: string; rangeStart: number; rangeEnd: number }
>;

export function parseHourRangeText(text: string): {
  start: number;
  end: number;
} {
  const m = text.match(/(\d+(?:\.\d+)?)\s*h?\s*[–-]\s*(\d+(?:\.\d+)?)/i);
  if (!m) return { start: 0, end: 23 };
  const start = Number.parseFloat(m[1]!);
  const end = Number.parseFloat(m[2]!);
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    return { start: 0, end: 23 };
  }
  return {
    start: Math.min(23.99, Math.max(0, start)),
    end: Math.min(23.99, Math.max(0, end)),
  };
}

export function formatHourRange(start: number, end: number): string {
  return `${formatTimelineClock(start)} – ${formatTimelineClock(end)}`;
}

/** Decimal hour (e.g. 22.1) → `22:06`. */
export function formatTimelineClock(hours: number): string {
  if (!Number.isFinite(hours)) return "00:00";
  const totalMins = Math.round(Math.min(23.99, Math.max(0, hours)) * 60);
  const hh = Math.floor(totalMins / 60) % 24;
  const mm = totalMins % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

/** `22:06`, `22:6`, or decimal hour `22.5` → fractional hours. */
export function parseTimelineClock(text: string): number | null {
  const t = text.trim();
  if (!t) return null;

  const clock = /^(\d{1,2}):(\d{1,2})$/.exec(t);
  if (clock) {
    const h = Number(clock[1]);
    const m = Number(clock[2]);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
    if (h < 0 || h > 23 || m < 0 || m > 59) return null;
    return Math.min(23.99, h + m / 60);
  }

  const n = Number.parseFloat(t.replace(",", "."));
  if (!Number.isFinite(n)) return null;
  return Math.min(23.99, Math.max(0, n));
}

export function emptyProfileTimes(): PreplyTimelineProfileTimes {
  return { a: "", b: "", c: "" };
}

export function defaultPreplyTimelineProfiles(
  labels: Record<PreplyTimelineProfileId, string>,
): PreplyTimelineProfile[] {
  return PREPLY_TIMELINE_PROFILE_IDS.map((id) => ({
    id,
    label: labels[id],
  }));
}

export function defaultPreplyTimelinePhases(
  defaults: PreplyTimelinePhaseDefaults,
): PreplyTimelinePhase[] {
  return PREPLY_TIMELINE_PHASE_IDS.map((id) => ({
    id,
    title: defaults[id].title,
    rangeStart: defaults[id].rangeStart,
    rangeEnd: defaults[id].rangeEnd,
    profileTimes: emptyProfileTimes(),
  }));
}

export function defaultPreplyTimelineDocument(
  phaseDefaults: PreplyTimelinePhaseDefaults,
  profileLabels: Record<PreplyTimelineProfileId, string>,
): PreplyTimelineDocument {
  return {
    profiles: defaultPreplyTimelineProfiles(profileLabels),
    phases: defaultPreplyTimelinePhases(phaseDefaults),
  };
}

function normalizePhase(
  hit: z.infer<typeof legacyPhaseSchema> | PreplyTimelinePhase,
  fallback: PreplyTimelinePhase,
): PreplyTimelinePhase {
  let rangeStart = fallback.rangeStart;
  let rangeEnd = fallback.rangeEnd;
  if ("rangeStart" in hit && typeof hit.rangeStart === "number") {
    rangeStart = hit.rangeStart;
  }
  if ("rangeEnd" in hit && typeof hit.rangeEnd === "number") {
    rangeEnd = hit.rangeEnd;
  }
  if ("timeRange" in hit && typeof hit.timeRange === "string" && hit.timeRange) {
    const parsed = parseHourRangeText(hit.timeRange);
    rangeStart = parsed.start;
    rangeEnd = parsed.end;
  }
  if (rangeEnd < rangeStart) {
    [rangeStart, rangeEnd] = [rangeEnd, rangeStart];
  }
  if (fallback.id === "book_2" && rangeStart === 15 && rangeEnd === 21) {
    rangeEnd = fallback.rangeEnd;
  }
  return {
    id: fallback.id,
    title: hit.title?.trim() || fallback.title,
    rangeStart,
    rangeEnd,
    profileTimes: {
      ...emptyProfileTimes(),
      ...(hit.profileTimes ?? {}),
    },
  };
}

export const PREPLY_TIMELINE_FIXED_PROFILE_LABELS: Record<
  PreplyTimelineProfileId,
  string
> = {
  a: "Farm Huyền",
  b: "Farm Dũng",
  c: "Farm Khoàng",
};

export const PREPLY_TIMELINE_SERVER_PROFILE_LABELS =
  PREPLY_TIMELINE_FIXED_PROFILE_LABELS;

export const PREPLY_TIMELINE_SERVER_PHASE_DEFAULTS: PreplyTimelinePhaseDefaults =
  {
    mail_login: {
      title: "Login mail — 3 accounts",
      rangeStart: 0,
      rangeEnd: 1,
    },
    signup: {
      title: "Sign up Preply — 3 accounts",
      rangeStart: 1,
      rangeEnd: 3,
    },
    book_1: { title: "Book lesson 1", rangeStart: 11, rangeEnd: 16 },
    book_2: { title: "Book lesson 2", rangeStart: 15, rangeEnd: 17 },
    tool_lesson_2_1: {
      title: "Tool lesson 2 — round 1",
      rangeStart: 17,
      rangeEnd: 18,
    },
    tool_lesson_2_2: {
      title: "Tool lesson 2 — round 2",
      rangeStart: 18,
      rangeEnd: 19,
    },
  };

export function coercePreplyTimelineDocument(
  saved: unknown,
  phaseDefaults: PreplyTimelinePhaseDefaults = PREPLY_TIMELINE_SERVER_PHASE_DEFAULTS,
  profileLabels: Record<PreplyTimelineProfileId, string> = PREPLY_TIMELINE_SERVER_PROFILE_LABELS,
): PreplyTimelineDocument {
  return mergePreplyTimelineDocument(saved, phaseDefaults, profileLabels);
}

export function parsePreplyTimelineDocument(
  saved: unknown,
): PreplyTimelineDocument | null {
  const merged = coercePreplyTimelineDocument(saved);
  const parsed = preplyTimelineDocumentSchema.safeParse(merged);
  return parsed.success ? parsed.data : null;
}

function mergeProfiles(
  saved: PreplyTimelineProfile[] | undefined,
  defaults: Record<PreplyTimelineProfileId, string>,
): PreplyTimelineProfile[] {
  const byId = new Map<PreplyTimelineProfileId, string>();
  for (const profile of saved ?? []) {
    if (!PREPLY_TIMELINE_PROFILE_IDS.includes(profile.id)) continue;
    const label = profile.label.trim();
    if (label) byId.set(profile.id, label.slice(0, 120));
  }
  return PREPLY_TIMELINE_PROFILE_IDS.map((id) => ({
    id,
    label: byId.get(id) ?? defaults[id],
  }));
}

function mergePhases(
  savedPhases:
    | Array<z.infer<typeof legacyPhaseSchema> | PreplyTimelinePhase>
    | undefined,
  phaseDefaults: PreplyTimelinePhaseDefaults,
): PreplyTimelinePhase[] {
  const base = defaultPreplyTimelinePhases(phaseDefaults);
  const byId = new Map(
    (savedPhases ?? []).map((phase) => [phase.id, phase]),
  );

  const orderedIds: PreplyTimelinePhaseId[] = [];
  for (const phase of savedPhases ?? []) {
    if (
      PREPLY_TIMELINE_PHASE_IDS.includes(phase.id) &&
      !orderedIds.includes(phase.id)
    ) {
      orderedIds.push(phase.id);
    }
  }
  for (const id of PREPLY_TIMELINE_PHASE_IDS) {
    if (!orderedIds.includes(id)) orderedIds.push(id);
  }

  return orderedIds.map((id) => {
    const fallback = base.find((phase) => phase.id === id)!;
    const hit = byId.get(id);
    return hit ? normalizePhase(hit, fallback) : fallback;
  });
}

export function mergePreplyTimelineDocument(
  saved: unknown,
  phaseDefaults: PreplyTimelinePhaseDefaults,
  profileLabels: Record<PreplyTimelineProfileId, string>,
): PreplyTimelineDocument {
  const base = defaultPreplyTimelineDocument(phaseDefaults, profileLabels);

  if (!saved) return base;

  if (Array.isArray(saved)) {
    const legacy = z.array(legacyPhaseSchema).safeParse(saved);
    if (!legacy.success) return base;
    return {
      profiles: base.profiles,
      phases: mergePhases(legacy.data, phaseDefaults),
    };
  }

  const doc = preplyTimelineDocumentSchema.safeParse(saved);
  if (doc.success) {
    return {
      profiles: mergeProfiles(doc.data.profiles, profileLabels),
      phases: mergePhases(doc.data.phases, phaseDefaults),
    };
  }

  const partial = z
    .object({
      profiles: z.array(profileSchema).optional(),
      phases: z.array(legacyPhaseSchema).optional(),
    })
    .safeParse(saved);
  if (!partial.success) return base;

  return {
    profiles: mergeProfiles(partial.data.profiles, profileLabels),
    phases: mergePhases(partial.data.phases, phaseDefaults),
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function randomTimeInMinuteRange(minStart: number, minEnd: number): string {
  const lo = Math.min(minStart, minEnd);
  const hi = Math.max(minStart, minEnd);
  if (hi < lo) {
    return `${pad2(Math.floor(lo / 60) % 24)}:${pad2(lo % 60)}`;
  }
  const pick = lo + Math.floor(Math.random() * (hi - lo + 1));
  const h = Math.floor(pick / 60) % 24;
  const m = pick % 60;
  return `${pad2(h)}:${pad2(m)}`;
}

/** Random HH:mm within [rangeStart, rangeEnd] on the 24h clock (e.g. 0–1 → 00:00–01:00). */
export function randomTimeInHourRange(
  rangeStart: number,
  rangeEnd: number,
): string {
  const lo = Math.min(rangeStart, rangeEnd);
  const hi = Math.max(rangeStart, rangeEnd);
  return randomTimeInMinuteRange(Math.round(lo * 60), Math.round(hi * 60));
}

/** Book 1: 1 profile before 12:00, 2 profiles between 14:00–16:00 (slot picked at random). */
function randomBook1ProfileTimes(
  phase: PreplyTimelinePhase,
): PreplyTimelineProfileTimes {
  const times = { ...emptyProfileTimes() };
  const slots = [...PREPLY_TIMELINE_PROFILE_IDS];
  const earlyIdx = Math.floor(Math.random() * slots.length);
  const earlyId = slots[earlyIdx]!;
  const lateIds = slots.filter((_, i) => i !== earlyIdx);

  const beforeMin = Math.round(Math.max(phase.rangeStart, 11) * 60);
  const beforeMax = Math.min(
    Math.round(Math.min(phase.rangeEnd, 12) * 60),
    12 * 60 - 1,
  );
  times[earlyId] = randomTimeInMinuteRange(beforeMin, beforeMax);

  const afternoonStart = Math.max(phase.rangeStart, 14);
  const afternoonEnd = Math.min(phase.rangeEnd, 16);
  for (const id of lateIds) {
    times[id] = randomTimeInHourRange(afternoonStart, afternoonEnd);
  }

  return times;
}

export function randomizePhaseProfileTimes(
  phase: PreplyTimelinePhase,
): PreplyTimelinePhase {
  if (phase.id === "book_1") {
    return { ...phase, profileTimes: randomBook1ProfileTimes(phase) };
  }
  const times = { ...emptyProfileTimes() };
  for (const id of PREPLY_TIMELINE_PROFILE_IDS) {
    times[id] = randomTimeInHourRange(phase.rangeStart, phase.rangeEnd);
  }
  return { ...phase, profileTimes: times };
}
