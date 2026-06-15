import covers from "@/data/ielts-hub-covers.json";

const COVER_MAP = covers as Record<string, string>;

export function ieltsHubCoverUrl(cardId: string): string | undefined {
  const url = COVER_MAP[cardId];
  return typeof url === "string" && url.trim() ? url.trim() : undefined;
}
