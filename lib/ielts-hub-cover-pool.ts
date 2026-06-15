import covers from "@/data/ielts-hub-covers.json";

function hashSeed(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) {
    h = (h * 31 + text.charCodeAt(i)) >>> 0;
  }
  return h;
}

const COVER_POOL = [
  ...new Set(
    Object.values(covers as Record<string, string>).filter(
      (url): url is string => typeof url === "string" && url.trim().length > 0,
    ),
  ),
].sort();

/** Pick a stable cover URL from the hub pool, skipping URLs in `avoid`. */
export function ieltsHubCoverFromPool(
  seed: string,
  avoid: string[] = [],
): string | undefined {
  if (COVER_POOL.length === 0) return undefined;
  const avoidSet = new Set(avoid.filter(Boolean));
  const h = hashSeed(seed);
  for (let i = 0; i < COVER_POOL.length; i++) {
    const url = COVER_POOL[(h + i) % COVER_POOL.length]!;
    if (!avoidSet.has(url)) return url;
  }
  return COVER_POOL[h % COVER_POOL.length];
}
