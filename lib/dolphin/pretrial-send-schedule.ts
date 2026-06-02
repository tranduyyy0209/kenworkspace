export const PRETRIAL_WINDOW_MS = 5 * 60 * 60 * 1000;
/** @deprecated UI no longer enforces a minimum gap; kept for default lesson offset. */
export const PRETRIAL_MIN_TUTOR_TO_STUDENT_MS = 90 * 60 * 1000;

const END_EPSILON_MS = 2000;
/** Random roll: student opens at least this long after tutor. */
const ROLL_MIN_TUTOR_TO_STUDENT_MS = 5 * 60 * 1000;
/** Minimum gap between pretrial phases (catalog → tutor → student Messages). */
const ROLL_MIN_PRETRIAL_PHASE_GAP_MS = 5 * 60 * 1000;
const MIN_STUDENT_TAIL_MS = 60 * 1000;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Snap local clock to :00 or :30 (nearest). */
export function roundTo30MinuteBoundary(d: Date): Date {
  const out = new Date(d);
  out.setSeconds(0, 0);
  out.setMilliseconds(0);
  const m = out.getMinutes();
  let rounded = Math.round(m / 30) * 30;
  if (rounded === 60) {
    out.setHours(out.getHours() + 1);
    rounded = 0;
  }
  out.setMinutes(rounded);
  return out;
}

/** Round up to next :00 or :30 (for defaults that must be ≥ a minimum time). */
export function ceilTo30MinuteBoundary(d: Date): Date {
  const out = new Date(d);
  out.setSeconds(0, 0);
  out.setMilliseconds(0);
  const m = out.getMinutes();
  if (m === 0 || m === 30) return out;
  if (m < 30) {
    out.setMinutes(30);
  } else {
    out.setMinutes(0);
    out.setHours(out.getHours() + 1);
  }
  return out;
}

/** Value for `<input type="datetime-local" />` in local time. */
export function formatDatetimeLocalValue(d: Date): string {
  const r = roundTo30MinuteBoundary(d);
  return `${r.getFullYear()}-${pad2(r.getMonth() + 1)}-${pad2(r.getDate())}T${pad2(r.getHours())}:${pad2(r.getMinutes())}`;
}

/** Same as {@link formatDatetimeLocalValue} but keeps exact minutes (no :00/:30 snap). */
export function formatDatetimeLocalValueExact(d: Date): string {
  const r = new Date(d);
  r.setSeconds(0, 0);
  r.setMilliseconds(0);
  return `${r.getFullYear()}-${pad2(r.getMonth() + 1)}-${pad2(r.getDate())}T${pad2(r.getHours())}:${pad2(r.getMinutes())}`;
}

const IRREGULAR_MINUTES: number[] = (() => {
  const out: number[] = [];
  for (let m = 0; m < 60; m++) {
    if (m !== 0 && m !== 30) out.push(m);
  }
  return out;
})();

function randomIrregularMinute(): number {
  return IRREGULAR_MINUTES[
    Math.floor(Math.random() * IRREGULAR_MINUTES.length)
  ]!;
}

/** Set a non-round minute (:00 / :30 excluded). */
export function withIrregularMinute(d: Date): Date {
  const out = new Date(d);
  out.setSeconds(0, 0);
  out.setMilliseconds(0);
  out.setMinutes(randomIrregularMinute());
  return out;
}

export function parseDatetimeLocalInput(value: string): Date | null {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

/** Snap `YYYY-MM-DDTHH:mm` to :00 or :30 for datetime-local values. */
export function snapDatetimeLocalTo30(value: string): string {
  if (!value.trim()) return value;
  const d = parseDatetimeLocalInput(value);
  if (!d) return value;
  return formatDatetimeLocalValue(roundTo30MinuteBoundary(d));
}

export type DatetimeLocal30Parts = {
  datePart: string;
  hour: string;
  minute: "00" | "30";
};

export function parseDatetimeLocal30Parts(
  value: string,
): DatetimeLocal30Parts | null {
  const snapped = snapDatetimeLocalTo30(value);
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(snapped);
  if (!m?.[1] || !m[2] || !m[3]) return null;
  return {
    datePart: m[1],
    hour: m[2],
    minute: m[3] === "30" ? "30" : "00",
  };
}

export function joinDatetimeLocal30Parts(parts: DatetimeLocal30Parts): string {
  const h = Math.max(0, Math.min(23, Number.parseInt(parts.hour, 10) || 0));
  return `${parts.datePart}T${pad2(h)}:${parts.minute}`;
}

/** Lesson time (reference + random helper). */
export function defaultPretrialLessonStartLocal(offsetMs = 0): string {
  const now = Date.now();
  const minMs =
    Math.max(
      now + PRETRIAL_MIN_TUTOR_TO_STUDENT_MS,
      now + 60 * 60 * 1000,
    ) + offsetMs;
  return formatDatetimeLocalValue(ceilTo30MinuteBoundary(new Date(minMs)));
}

function defaultOpenAnchorMs(offsetMs = 0): number {
  return Date.now() + offsetMs;
}

/** Default tutor open time; optional offset (e.g. pair B +2h). */
export function defaultPretrialTutorOpenLocal(offsetMs = 0): string {
  return formatDatetimeLocalValue(
    ceilTo30MinuteBoundary(new Date(defaultOpenAnchorMs(offsetMs) + 5 * 60 * 1000)),
  );
}

/** When to open the student profile (default: shortly after tutor). */
export function defaultPretrialStudentOpenLocal(tutorAt: Date): string {
  return formatDatetimeLocalValue(
    roundTo30MinuteBoundary(new Date(tutorAt.getTime() + 15 * 60 * 1000)),
  );
}

/** Phase 1 default: student catalog (save + outreach) before tutor Messages. */
export function defaultPretrialStudentCatalogOpenLocal(offsetMs = 0): string {
  return formatDatetimeLocalValueExact(
    withIrregularMinute(new Date(defaultOpenAnchorMs(offsetMs) + 2 * 60 * 1000)),
  );
}

/**
 * User-chosen open times: student in the future and after tutor.
 * Tutor may be in the past → Start opens tutor immediately.
 */
export function isPretrialSendPlanFeasible(
  tutorAt: Date,
  studentAt: Date,
  nowMs: number = Date.now(),
): boolean {
  const t = tutorAt.getTime();
  const s = studentAt.getTime();
  if (Number.isNaN(t) || Number.isNaN(s)) return false;
  if (s <= nowMs) return false;
  return s > t;
}

/** Pretrial Launch: catalog → tutor Messages → student Messages (all before lesson). */
export function isPretrialThreePhasePlanFeasible(
  studentCatalogAt: Date,
  tutorAt: Date,
  studentMessagesAt: Date,
  nowMs: number = Date.now(),
): boolean {
  const c = studentCatalogAt.getTime();
  const t = tutorAt.getTime();
  const s = studentMessagesAt.getTime();
  if (Number.isNaN(c) || Number.isNaN(t) || Number.isNaN(s)) return false;
  if (s <= nowMs) return false;
  return c < t && t < s;
}

function pickMsInRange(lowerMs: number, upperMs: number): number {
  if (upperMs <= lowerMs) return lowerMs;
  return lowerMs + Math.random() * (upperMs - lowerMs);
}

/** Random local time in `[lowerMs, upperMs]` with a non-:00/:30 minute. */
function pickIrregularDatetimeInRange(
  lowerMs: number,
  upperMs: number,
  maxTries = 16,
): Date {
  for (let i = 0; i < maxTries; i++) {
    const d0 = new Date(pickMsInRange(lowerMs, upperMs));
    // Add seconds jitter so times aren't always HH:MM:00.
    d0.setSeconds(5 + Math.floor(Math.random() * 50), 0); // 05..54
    const d = withIrregularMinute(d0);
    const t = d.getTime();
    if (t >= lowerMs && t <= upperMs) return d;
  }
  const mid0 = new Date((lowerMs + upperMs) / 2);
  mid0.setSeconds(5 + Math.floor(Math.random() * 50), 0);
  const mid = withIrregularMinute(mid0);
  if (mid.getTime() < lowerMs) return new Date(lowerMs);
  if (mid.getTime() > upperMs) return new Date(upperMs);
  return mid;
}

/**
 * Random tutor/student open times: both before `lessonStart`, minutes not :00/:30,
 * student a few minutes after tutor.
 */
export function rollPretrialOpenTimes(
  lessonStart: Date | null,
  nowMs: number = Date.now(),
): { tutorAt: Date; studentAt: Date } {
  const lessonMs =
    lessonStart && !Number.isNaN(lessonStart.getTime())
      ? lessonStart.getTime()
      : nowMs + 3 * 60 * 60 * 1000;

  const studentUpper = lessonMs - END_EPSILON_MS;
  const earliestTutorMs = Math.max(
    nowMs + 2 * 60 * 1000,
    lessonMs - PRETRIAL_WINDOW_MS,
  );
  const latestTutorMs = studentUpper - ROLL_MIN_TUTOR_TO_STUDENT_MS;

  if (latestTutorMs < earliestTutorMs) {
    const studentAt = pickIrregularDatetimeInRange(
      Math.max(nowMs + 3 * 60 * 1000, studentUpper - 50 * 60 * 1000),
      studentUpper,
    );
    const tutorUpper = Math.min(
      studentAt.getTime() - MIN_STUDENT_TAIL_MS,
      studentUpper - MIN_STUDENT_TAIL_MS,
    );
    const tutorLower = Math.max(
      nowMs + 2 * 60 * 1000,
      tutorUpper - 4 * 60 * 60 * 1000,
    );
    const tutorAt = pickIrregularDatetimeInRange(
      Math.min(tutorLower, tutorUpper),
      Math.max(tutorLower, tutorUpper),
    );
    return { tutorAt, studentAt };
  }

  const tutorAt = pickIrregularDatetimeInRange(earliestTutorMs, latestTutorMs);
  const studentLower = tutorAt.getTime() + ROLL_MIN_TUTOR_TO_STUDENT_MS;
  const studentAt = pickIrregularDatetimeInRange(
    Math.min(studentLower, studentUpper - MIN_STUDENT_TAIL_MS),
    studentUpper,
  );

  return { tutorAt, studentAt };
}

/**
 * Random pretrial phases (irregular minutes, ordered):
 * 1 student catalog → 2 tutor Messages → 3 student Messages (first inbox = tutor).
 */
export function rollPretrialThreePhaseOpenTimes(
  lessonStart: Date | null,
  nowMs: number = Date.now(),
): { studentCatalogAt: Date; tutorAt: Date; studentAt: Date } {
  const lessonMs =
    lessonStart && !Number.isNaN(lessonStart.getTime())
      ? lessonStart.getTime()
      : nowMs + 3 * 60 * 60 * 1000;

  const studentUpper = lessonMs - END_EPSILON_MS;
  const windowStart = Math.max(
    nowMs + 2 * 60 * 1000,
    lessonMs - PRETRIAL_WINDOW_MS,
  );

  const minStudentMs =
    windowStart + 2 * ROLL_MIN_PRETRIAL_PHASE_GAP_MS;
  const studentAt =
    minStudentMs >= studentUpper
      ? pickIrregularDatetimeInRange(
          Math.max(nowMs + 3 * 60 * 1000, studentUpper - 50 * 60 * 1000),
          studentUpper,
        )
      : pickIrregularDatetimeInRange(minStudentMs, studentUpper);

  const tutorUpper = studentAt.getTime() - ROLL_MIN_PRETRIAL_PHASE_GAP_MS;
  const tutorLower = windowStart + ROLL_MIN_PRETRIAL_PHASE_GAP_MS;
  const tutorAt = pickIrregularDatetimeInRange(
    Math.min(tutorLower, tutorUpper),
    Math.max(tutorLower, tutorUpper),
  );

  const catalogUpper = tutorAt.getTime() - ROLL_MIN_PRETRIAL_PHASE_GAP_MS;
  const catalogLower = windowStart;
  const studentCatalogAt = pickIrregularDatetimeInRange(
    Math.min(catalogLower, catalogUpper),
    Math.max(catalogLower, catalogUpper),
  );

  return { studentCatalogAt, tutorAt, studentAt };
}

/**
 * Roll 3 imminent open times all within now → now+1h, ordered catalog < tutor < student.
 * Used when there is no fixed lesson start (form "Random open times" button).
 *   catalog : now + 0–15 min
 *   tutor   : catalog + 5–20 min
 *   student : tutor  + 5–20 min   (capped at now+60 min)
 */
export function rollImminentThreePhaseOpenTimes(
  nowMs: number = Date.now(),
): { studentCatalogAt: Date; tutorAt: Date; studentAt: Date } {
  const HOUR = 60 * 60 * 1000;
  const cap = nowMs + HOUR;

  const catalogAt = pickIrregularDatetimeInRange(
    nowMs + 1 * 60 * 1000,
    nowMs + 15 * 60 * 1000,
  );
  const tutorAt = pickIrregularDatetimeInRange(
    catalogAt.getTime() + 5 * 60 * 1000,
    Math.min(catalogAt.getTime() + 20 * 60 * 1000, cap - 10 * 60 * 1000),
  );
  const studentAt = pickIrregularDatetimeInRange(
    tutorAt.getTime() + 5 * 60 * 1000,
    Math.min(tutorAt.getTime() + 20 * 60 * 1000, cap),
  );

  return { studentCatalogAt: catalogAt, tutorAt, studentAt };
}

/** @deprecated Use {@link isPretrialSendPlanFeasible} + explicit open times. */
export function isPretrialScheduleFeasible(
  lessonStart: Date,
  nowMs: number = Date.now(),
): boolean {
  const end = lessonStart.getTime();
  const start = end - PRETRIAL_WINDOW_MS;
  const tutorLatest = end - ROLL_MIN_TUTOR_TO_STUDENT_MS - END_EPSILON_MS;
  const earliestTutor = Math.max(start, nowMs);
  return end > nowMs && tutorLatest > start && earliestTutor < tutorLatest;
}

/** @deprecated Use {@link rollPretrialOpenTimes}. */
export function rollPretrialSendSchedule(lessonStart: Date): {
  tutorAt: Date;
  studentAt: Date;
} {
  return rollPretrialOpenTimes(lessonStart);
}

/** @deprecated Lesson chats no longer require pre-lesson headroom. */
export const LESSON_OPEN_MIN_HEADROOM_MS = 5 * 60 * 1000;
/** Enter classroom ~1.5–2.5 min after lesson start (wall clock). */
const LESSON_CLASSROOM_ENTRY_AFTER_START_MIN_MS = 90 * 1000;
const LESSON_CLASSROOM_ENTRY_AFTER_START_MAX_MS = 150 * 1000;
/** Long after the entry window — reconnect opens profiles soon. */
const LESSON_RECONNECT_AFTER_ENTRY_MS = 45 * 60 * 1000;
/** Preply lesson chats: student opens shortly after tutor (random). */
const LESSON_STUDENT_AFTER_TUTOR_MIN_MS = 12 * 1000;
const LESSON_STUDENT_AFTER_TUTOR_MAX_MS = 60 * 1000;

/** In-lesson automation: lesson start may be in the past by up to ~1 min. */
export function isLessonScheduleFeasible(
  lessonStart: Date,
  nowMs: number = Date.now(),
): boolean {
  const end = lessonStart.getTime();
  return !Number.isNaN(end) && end > nowMs - 60_000;
}

function rollLessonStudentAfterTutor(tutorAt: Date): Date {
  const gap =
    LESSON_STUDENT_AFTER_TUTOR_MIN_MS +
    Math.random() *
      (LESSON_STUDENT_AFTER_TUTOR_MAX_MS - LESSON_STUDENT_AFTER_TUTOR_MIN_MS);
  return new Date(tutorAt.getTime() + gap);
}

/** Lesson time passed (or too soon for pre-lesson window) → open profiles almost now. */
export function rollLessonImmediateOpenTimes(
  nowMs: number = Date.now(),
): { tutorAt: Date; studentAt: Date } {
  const tutorAt = new Date(nowMs + 1_500);
  return { tutorAt, studentAt: rollLessonStudentAfterTutor(tutorAt) };
}

/**
 * Scheduled lesson: wait until ~2 min after lesson start before opening Dolphin.
 * Long after that window: reconnect (open soon).
 */
export function rollLessonProfileOpenPlan(
  lessonStart: Date,
  nowMs: number = Date.now(),
): { tutorAt: Date; studentAt: Date; openNow: boolean } {
  const lessonMs = lessonStart.getTime();
  if (Number.isNaN(lessonMs)) {
    const immediate = rollLessonImmediateOpenTimes(nowMs);
    return { ...immediate, openNow: true };
  }
  // If the lesson has already started (user pressed Start late), open immediately.
  // Waiting for the "entry window" would be nonsensical for a missed start time.
  if (nowMs >= lessonMs) {
    const immediate = rollLessonImmediateOpenTimes(nowMs);
    return { ...immediate, openNow: true };
  }
  const entryMidMs =
    lessonMs +
    (LESSON_CLASSROOM_ENTRY_AFTER_START_MIN_MS +
      LESSON_CLASSROOM_ENTRY_AFTER_START_MAX_MS) /
      2;
  if (nowMs > entryMidMs + LESSON_RECONNECT_AFTER_ENTRY_MS) {
    return { ...rollLessonImmediateOpenTimes(nowMs), openNow: true };
  }
  return { ...rollLessonProfileOpenTimes(lessonStart, nowMs), openNow: false };
}

/** Jitter within the entry window — do not use {@link withIrregularMinute} (it randomizes the whole minute). */
function lessonOpenJitterMs(): number {
  return Math.floor(Math.random() * 45_000);
}

export function rollLessonProfileOpenTimes(
  lessonStart: Date,
  nowMs: number = Date.now(),
): { tutorAt: Date; studentAt: Date } {
  const lessonMs = lessonStart.getTime();
  const entryOffset =
    LESSON_CLASSROOM_ENTRY_AFTER_START_MIN_MS +
    Math.random() *
      (LESSON_CLASSROOM_ENTRY_AFTER_START_MAX_MS -
        LESSON_CLASSROOM_ENTRY_AFTER_START_MIN_MS);
  let tutorAt = new Date(lessonMs + entryOffset + lessonOpenJitterMs());

  const latestEntryMs = lessonMs + LESSON_CLASSROOM_ENTRY_AFTER_START_MAX_MS;
  const minTutorMs = nowMs + 2 * 60 * 1000;
  if (tutorAt.getTime() < minTutorMs && nowMs > latestEntryMs) {
    tutorAt = new Date(minTutorMs + lessonOpenJitterMs());
  }

  let studentAt = new Date(
    rollLessonStudentAfterTutor(tutorAt).getTime() + lessonOpenJitterMs(),
  );
  if (studentAt.getTime() <= tutorAt.getTime()) {
    studentAt = new Date(tutorAt.getTime() + LESSON_STUDENT_AFTER_TUTOR_MIN_MS);
  }
  return { tutorAt, studentAt };
}
