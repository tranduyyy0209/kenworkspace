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
