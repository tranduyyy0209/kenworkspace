/**
 * High-entropy delays and draws for automation — avoids fixed bands that
 * repeat identically across runs (same min/max every time reads as robotic).
 */

export function randInt(min: number, max: number): number {
  if (max <= min) return min;
  return Math.floor(min + Math.random() * (max - min + 1));
}

export function randFloat(min: number, max: number): number {
  if (max <= min) return min;
  return min + Math.random() * (max - min);
}

/**
 * Pause length (ms): jittered bounds each call + mild heavy tail + rare long
 * distraction so consecutive runs don't share one obvious distribution.
 */
export function randomPauseMs(minMs: number, maxMs: number): number {
  const lo0 = Math.min(minMs, maxMs);
  const hi0 = Math.max(minMs, maxMs);
  const stretchLo = lo0 * randFloat(0.72, 1.18);
  const stretchHi = hi0 * randFloat(0.88, 1.52);
  const lo = Math.round(Math.min(stretchLo, stretchHi));
  const hi = Math.round(Math.max(stretchLo, stretchHi, lo + 35));

  // Non-uniform sample: mix two uniforms + optional power skew
  const skew = randFloat(0.55, 1.45);
  const t = Math.pow(Math.random(), skew);
  let ms = Math.round(lo + (hi - lo) * t);

  if (Math.random() < 0.12) ms += randInt(180, 3_200);
  if (Math.random() < 0.045) ms += randInt(600, 9_500);
  if (Math.random() < 0.07) ms += randInt(40, 420);

  return Math.min(Math.max(ms, 20), 60_000);
}

/** Bernoulli with probability drawn uniformly in [pLo, pHi] for extra variance. */
export function randomChance(pLo: number, pHi: number): boolean {
  const p = Math.min(1, Math.max(0, randFloat(pLo, pHi)));
  return Math.random() < p;
}
