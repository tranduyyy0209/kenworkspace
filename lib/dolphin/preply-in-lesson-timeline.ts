export type LessonTimelineMessage = {
  role: "teacher" | "student";
  text: string;
  atSec?: number;
};

export type LessonShape = "trial" | "session2";

function clampInt(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, Math.round(n)));
}

function randomInt(lo: number, hi: number): number {
  return lo + Math.floor(Math.random() * (hi - lo + 1));
}

function lessonContentBounds(
  durationSec: number,
  shape: LessonShape,
): { contentStart: number; contentEnd: number; openingWindowSec: number; closingWindowSec: number } {
  if (shape === "trial") {
    const openingWindowSec = 90;
    const closingWindowSec = 90;
    return {
      openingWindowSec,
      closingWindowSec,
      contentStart: openingWindowSec,
      contentEnd: Math.max(openingWindowSec + 1, durationSec - closingWindowSec),
    };
  }

  const openingWindowSec = clampInt(durationSec * 0.05, 100, 240);
  const closingWindowSec = clampInt(durationSec * 0.08, 100, 360);
  return {
    openingWindowSec,
    closingWindowSec,
    contentStart: openingWindowSec,
    contentEnd: Math.max(openingWindowSec + 1, durationSec - closingWindowSec),
  };
}

function gapAfterMessage(
  prev: LessonTimelineMessage,
  longSession: boolean,
): number {
  if (prev.role === "teacher") {
    let gap = randomInt(28, longSession ? 240 : 190);
    if (Math.random() < 0.22) gap += randomInt(75, longSession ? 320 : 260);
    if (Math.random() < 0.08) gap += randomInt(40, 95);
    return gap;
  }
  let gap = randomInt(6, longSession ? 48 : 38);
  if (Math.random() < 0.35) gap += randomInt(12, 55);
  return gap;
}

/**
 * Spread message timestamps across a lesson with messy human-ish spacing.
 * Role-aware gaps: students often pause longer after a drill; tutors reply faster.
 */
export function buildLessonTimeline(
  messages: LessonTimelineMessage[],
  durationSec: number,
  shape: LessonShape,
): LessonTimelineMessage[] {
  const n = messages.length;
  if (n === 0) return messages;

  const { contentStart, contentEnd, openingWindowSec, closingWindowSec } =
    lessonContentBounds(durationSec, shape);
  const longSession = shape === "session2" && durationSec >= 45 * 60;

  const out = messages.map((m) => ({ ...m }));

  const openingCount = clampInt(
    Math.min(4, Math.max(2, Math.floor(n * 0.18))),
    2,
    4,
  );

  for (let i = 0; i < Math.min(openingCount, n); i++) {
    const spread = openingCount <= 1 ? 0 : i / (openingCount - 1);
    const t = spread * (openingWindowSec - 12) + randomInt(0, 18);
    out[i]!.atSec = clampInt(t, 0, durationSec);
  }

  let t =
    out[Math.min(openingCount, n) - 1]?.atSec ??
    randomInt(8, Math.max(12, openingWindowSec - 20));

  for (let i = openingCount; i < Math.max(openingCount, n - 2); i++) {
    const prev = out[i - 1]!;
    t += gapAfterMessage(prev, longSession);
    if (Math.random() < 0.12) t += randomInt(50, 140);
    out[i]!.atSec = clampInt(t, contentStart, contentEnd);
  }

  let last = 0;
  for (const m of out) {
    m.atSec = Math.max(last, m.atSec ?? last);
    last = m.atSec!;
  }

  const burstMaxGap = longSession ? 72 : 42;
  for (let i = 1; i < n; i++) {
    if (out[i]!.role === out[i - 1]!.role) {
      const burstCap =
        out[i - 1]!.atSec! + 8 + Math.floor(Math.random() * burstMaxGap);
      if (out[i]!.atSec! > burstCap) {
        out[i]!.atSec = burstCap;
      }
    }
  }

  last = 0;
  for (const m of out) {
    m.atSec = Math.max(last, m.atSec ?? last);
    last = m.atSec!;
  }

  if (n >= 2) {
    const penLo = durationSec - closingWindowSec + 8;
    const pen = clampInt(
      penLo + Math.floor(Math.random() * 38),
      0,
      durationSec - 25,
    );
    const fin = clampInt(
      Math.max(pen + 10 + Math.floor(Math.random() * 55), durationSec - 22),
      pen + 6,
      durationSec - 2,
    );
    out[n - 2]!.atSec = Math.max(out[n - 3]?.atSec ?? 0, pen);
    out[n - 1]!.atSec = Math.max(out[n - 2]!.atSec! + 6, fin);
  }

  last = 0;
  for (const m of out) {
    m.atSec = clampInt(Math.max(last, m.atSec ?? last), 0, durationSec);
    last = m.atSec!;
  }

  return out;
}

/** Wall-clock delay from lesson start for a bubble (matches preview mm:ss). */
export function lessonWallMsForAtSec(atSec: number): number {
  const s = Number.isFinite(atSec) ? Math.max(0, atSec) : 0;
  return Math.round(s * 1000);
}

/**
 * Compressed arc for serverless automation (legacy). Prefer client scheduling
 * with {@link lessonWallMsForAtSec} for 50/110 min lessons.
 */
export const PREPLY_IN_LESSON_TIMELINE_TARGET_MS = 150_000;

export function compressedLessonTimelineMs(
  atSec: number,
  durationSec: number,
): number {
  const s = Number.isFinite(atSec) ? Math.max(0, atSec) : 0;
  const d = Number.isFinite(durationSec) ? Math.max(60, durationSec) : 60;
  return Math.round((s / d) * PREPLY_IN_LESSON_TIMELINE_TARGET_MS);
}
