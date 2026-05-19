export type LessonTimelineMessage = {
  role: "teacher" | "student";
  text: string;
  atSec?: number;
};

export type LessonShape = "trial" | "session2";

function clampInt(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, Math.round(n)));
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

/**
 * Spread message timestamps across a lesson with messy human-ish spacing.
 * Long sessions use a wider middle band so drills do not cluster around ~50% runtime.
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
  const midBandStart = longSession
    ? contentStart + Math.round((contentEnd - contentStart) * 0.1)
    : contentStart;
  const midBandEnd = longSession
    ? contentEnd - Math.round((contentEnd - contentStart) * 0.08)
    : contentEnd;

  const out = messages.map((m) => ({ ...m }));

  const openingCount = clampInt(
    Math.min(4, Math.max(2, Math.floor(n * 0.18))),
    2,
    4,
  );

  for (let i = 0; i < Math.min(openingCount, n); i++) {
    const t = (i / Math.max(1, openingCount - 1)) * (openingWindowSec - 10);
    out[i]!.atSec = clampInt(t + Math.random() * 12, 0, durationSec);
  }

  const midStartIdx = openingCount;
  const midEndIdx = Math.max(midStartIdx, n - 2);
  const midCount = Math.max(0, midEndIdx - midStartIdx);
  for (let k = 0; k < midCount; k++) {
    const i = midStartIdx + k;
    const midBase =
      midCount === 1
        ? (midBandStart + midBandEnd) / 2
        : midBandStart + (k / (midCount - 1)) * (midBandEnd - midBandStart);
    const jitter = (Math.random() - 0.5) * (55 + Math.random() * 55);
    let t = clampInt(midBase + jitter, midBandStart, midBandEnd);

    const prev = out[i - 1];
    if (prev?.text) {
      const len = prev.text.length;
      if (Math.random() < 0.42) {
        t += clampInt(
          Math.min(125, Math.floor(len / 26)) + Math.floor(Math.random() * 58),
          0,
          200,
        );
      }
      if (Math.random() < 0.22) {
        t += 42 + Math.floor(Math.random() * 155);
      }
    }
    out[i]!.atSec = clampInt(t, midBandStart, midBandEnd);
  }

  let last = 0;
  for (const m of out) {
    const raw = m.atSec ?? last;
    m.atSec = Math.max(last, raw);
    last = m.atSec;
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
