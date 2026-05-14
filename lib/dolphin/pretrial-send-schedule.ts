const FIVE_H_MS = 5 * 60 * 60 * 1000;
/** Minimum wall time between tutor DM automation and student DM (reads human). */
const MIN_TUTOR_TO_STUDENT_MS = 90 * 60 * 1000;
const END_EPSILON_MS = 2000;
/** At least this much tail after `studentAt` for jitter inside the window. */
const MIN_STUDENT_TAIL_MS = 60 * 1000;

/**
 * True when there is still room to draw random tutor/student send times entirely
 * after `now` inside `[lessonStart − 5h, lessonStart)` (tutor before student).
 */
export function isPretrialScheduleFeasible(
  lessonStart: Date,
  nowMs: number = Date.now(),
): boolean {
  const end = lessonStart.getTime();
  const start = end - FIVE_H_MS;
  const tutorLatest = end - MIN_TUTOR_TO_STUDENT_MS - END_EPSILON_MS;
  const earliestTutor = Math.max(start, nowMs);
  return end > nowMs && tutorLatest > start && earliestTutor < tutorLatest;
}

/** Random send times in `[lessonStart − 5h, lessonStart)`; tutor before student. */
export function rollPretrialSendSchedule(lessonStart: Date): {
  tutorAt: Date;
  studentAt: Date;
} {
  const end = lessonStart.getTime();
  const start = end - FIVE_H_MS;
  const tutorUpper = end - MIN_TUTOR_TO_STUDENT_MS - END_EPSILON_MS;
  const span = tutorUpper - start;
  if (span <= 0) {
    throw new Error("Lesson start window too narrow for tutor/student spacing");
  }
  const tutorMs = start + Math.random() * span;
  const studentLower = tutorMs + MIN_TUTOR_TO_STUDENT_MS;
  const studentUpper = end - END_EPSILON_MS;
  const studentSpan = studentUpper - studentLower;
  if (studentSpan < MIN_STUDENT_TAIL_MS) {
    throw new Error("Lesson start window too narrow for tutor/student spacing");
  }
  const studentMs =
    studentLower + Math.random() * (studentSpan - MIN_STUDENT_TAIL_MS);
  return { tutorAt: new Date(tutorMs), studentAt: new Date(studentMs) };
}
