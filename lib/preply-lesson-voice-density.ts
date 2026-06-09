/** ~5× speech vs sparse chat-only voice (50p ≈ full lecture + deep expansion). */
export function lessonVoiceDensityMult(durationSec: number): number {
  const env = process.env.PREPLY_LESSON_VOICE_DENSITY?.trim();
  if (env) {
    const n = Number(env);
    if (Number.isFinite(n) && n >= 1 && n <= 12) return n;
  }
  return durationSec <= 26 * 60 ? 3 : 5;
}

/** Fraction of lesson wall clock used as base before density mult. */
export function lectureSpeechFillRatio(durationSec: number): number {
  const env = process.env.PREPLY_LESSON_VOICE_FILL?.trim();
  if (env) {
    const n = Number(env);
    if (Number.isFinite(n) && n > 0 && n <= 1.05) return n;
  }
  if (durationSec <= 26 * 60) return 0.92;
  return 1;
}

/** Target tutor speech seconds to generate (played back-to-back). */
export function speechTargetSec(durationSec: number): number {
  const d = Math.max(60, durationSec);
  return d * lectureSpeechFillRatio(d) * lessonVoiceDensityMult(d);
}

export function segmentTargetCount(durationSec: number): number {
  const targetSpeechSec = speechTargetSec(durationSec);
  const avgSec = 11;
  return Math.min(
    2800,
    Math.max(150, Math.ceil(targetSpeechSec / avgSec)),
  );
}
