import covers from "@/data/ielts-hub-covers.json";
import photos from "@/data/ielts-hub-photos.json";

/** Hand-picked photos win over the generated list, so no two cards look the same. */
const COVER_MAP: Record<string, string> = {
  ...(covers as Record<string, string>),
  ...photos.cards,
};

export function ieltsHubCoverUrl(cardId: string): string | undefined {
  const url = COVER_MAP[cardId];
  return typeof url === "string" && url.trim() ? url.trim() : undefined;
}

/**
 * Covers for the by-question-type cards, in the order given. A passage has several of
 * these, so only its first one gets the passage photo; the rest take unused photos.
 */
export function sectionCovers(
  cards: Array<{ id: string; passageId: string }>,
): Map<string, string> {
  const used = new Set<string>();
  const out = new Map<string, string>();
  const rest: string[] = [];
  for (const card of cards) {
    const own = ieltsHubCoverUrl(card.passageId);
    if (own && !used.has(own)) {
      used.add(own);
      out.set(card.id, own);
    } else {
      rest.push(card.id);
    }
  }
  const passagePhotos = Object.keys(COVER_MAP)
    .filter((id) => /^(reading|listening)-passage/.test(id))
    .map((id) => COVER_MAP[id]!);
  const pool = [...new Set([...photos.photos, ...passagePhotos])].filter(
    (url) => !used.has(url),
  );
  rest.forEach((id, i) => out.set(id, pool[i % pool.length]!));
  return out;
}

/** One photo per custom topic, with no repeats until the photos run out. */
export function customTopicCovers(topicIds: string[]): Map<string, string> {
  const pool = photos.topics;
  const used = new Set<number>();
  const out = new Map<string, string>();
  for (const id of [...topicIds].sort()) {
    if (used.size === pool.length) used.clear();
    let i = 0;
    for (const ch of id) i = (i * 31 + ch.charCodeAt(0)) % pool.length;
    while (used.has(i)) i = (i + 1) % pool.length;
    used.add(i);
    out.set(id, pool[i]!);
  }
  return out;
}

/** Hosts the hub may load cover photos from. */
export function coverHostAllowed(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return (
      host === "engnovate.com" ||
      host === "upload.wikimedia.org" ||
      host === "thumb.wikimedia.org" ||
      host === "suijm9clouobj.vcdn.cloud" ||
      host === "images.unsplash.com"
    );
  } catch {
    return false;
  }
}
