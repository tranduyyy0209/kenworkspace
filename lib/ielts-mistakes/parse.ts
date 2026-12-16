/** Pure parsers shared by the sheet import (server) and the mistake form (browser). */

/** "Cam 11 · T1" / "Cambridge 11 Test 1" / "C11T1" → cambridge-11 / test-1. */
export function parseTestLabel(raw: string): { setId: string | null; testId: string | null } {
  const cam = raw.match(/(?:cam(?:bridge)?|c)\s*(\d{1,2})/i);
  const test = raw.match(/(?:test|t)\s*(\d)/i);
  return {
    setId: cam ? `cambridge-${Number(cam[1])}` : null,
    testId: cam && test ? `test-${Number(test[1])}` : null,
  };
}

/** "10" → [10]; "19-20" → [19, 20]; "1, 3" → [1, 3]. Only 1–40. */
export function parseQuestionNumbers(raw: string): number[] {
  const out = new Set<number>();
  for (const piece of raw.split(/[,;&]/)) {
    const range = piece.match(/(\d{1,2})\s*[-–—]\s*(\d{1,2})/);
    if (range) {
      const a = Number(range[1]);
      const b = Number(range[2]);
      if (b >= a && b - a <= 5) for (let q = a; q <= b; q++) out.add(q);
      continue;
    }
    const single = piece.match(/\d{1,2}/);
    if (single) out.add(Number(single[0]));
  }
  return [...out].filter((q) => q >= 1 && q <= 40).sort((a, b) => a - b);
}

/** [19, 20] → "19-20"; [4] → "4"; [1, 3] → "1, 3". */
export function formatQuestionInput(nums: number[]): string {
  if (nums.length === 0) return "";
  const sorted = [...nums].sort((a, b) => a - b);
  const contiguous = sorted.every((n, i) => i === 0 || n === sorted[i - 1] + 1);
  if (sorted.length > 1 && contiguous) return `${sorted[0]}-${sorted[sorted.length - 1]}`;
  return sorted.join(", ");
}
