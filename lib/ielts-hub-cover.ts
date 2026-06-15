/** Deterministic placeholder cover gradients when no real image is available. */

const GRADIENTS = [
  "from-zinc-500 via-zinc-400 to-zinc-300",
  "from-stone-500 via-stone-400 to-stone-300",
  "from-neutral-500 via-neutral-400 to-neutral-300",
  "from-slate-500 via-slate-400 to-slate-300",
] as const;

function hashSeed(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) {
    h = (h * 31 + text.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function ieltsHubCoverGradient(seed: string): string {
  return GRADIENTS[hashSeed(seed) % GRADIENTS.length]!;
}

export function ieltsHubCoverInitial(title: string): string {
  const cleaned = title.replace(/^\[[^\]]+\]\s*-\s*/, "").trim();
  const ch = cleaned.charAt(0).toUpperCase();
  return ch || "?";
}

/** Passage/part badge colors — YouPass-style on cover art only. */
export const IELTS_HUB_PART_BADGE_CLASS: Record<number, string> = {
  1: "bg-orange-500 text-white",
  2: "bg-sky-600 text-white",
  3: "bg-violet-600 text-white",
  4: "bg-emerald-600 text-white",
};

export function ieltsHubPartBadgeClass(part: number): string {
  return (
    IELTS_HUB_PART_BADGE_CLASS[part] ??
    "bg-zinc-600 text-white"
  );
}
