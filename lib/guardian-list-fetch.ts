/**
 * Shared Guardian list-fetch logic — used by both the API route handler and
 * the server-side pre-fetch in `app/news/page.tsx` (streaming SSR).
 */
import { isWomensFootballHeadline } from "@/lib/bbc-football-rss-shared";
import type { GuardianListItem } from "@/lib/guardian-content-types";

type GuardianApiResult = {
  id?: string;
  webTitle?: string;
  webUrl?: string;
  webPublicationDate?: string;
  fields?: { thumbnail?: string; trailText?: string };
};

type GuardianSearchEnvelope = {
  response?: {
    status?: string;
    message?: string;
    results?: GuardianApiResult[];
  };
};

function stripHtml(s: string): string {
  return s.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

/**
 * Sections we accept from callers. `sport` is remapped to Guardian's `football`
 * section under the hood; the rest pass through 1:1 to Guardian's section IDs.
 */
export type GuardianListSection =
  | "world"
  | "sport"
  | "business"
  | "technology"
  | "lifeandstyle"
  | "culture"
  | "travel";

/** Optional SSR prefetch map for `/news?src=guardian` tabs. */
export type GuardianHubInitialBySection = Partial<
  Record<GuardianListSection, GuardianListItem[]>
>;

/** Tab order for `/news?src=guardian`. */
export const GUARDIAN_HUB_SECTIONS: readonly GuardianListSection[] = [
  "world",
  "sport",
  "business",
  "technology",
  "lifeandstyle",
  "culture",
  "travel",
] as const;

const GUARDIAN_HUB_SECTION_SET = new Set<string>(GUARDIAN_HUB_SECTIONS);

/**
 * Active hub section from `gsection=` or legacy `gtab=sport`.
 */
export function parseGuardianHubSectionParam(
  params: Pick<URLSearchParams, "get">,
): GuardianListSection {
  if (params.get("gtab") === "sport") return "sport";
  const raw = params.get("gsection")?.trim().toLowerCase() ?? "";
  if (raw && GUARDIAN_HUB_SECTION_SET.has(raw)) {
    return raw as GuardianListSection;
  }
  return "world";
}

/** Builds `/news?…` query for Guardian hub while preserving unrelated params. */
export function guardianHubListReturnTo(
  section: GuardianListSection,
  current: URLSearchParams,
): string {
  const p = new URLSearchParams(current.toString());
  p.set("src", "guardian");
  p.delete("gtab");
  if (section === "world") p.delete("gsection");
  else p.set("gsection", section);
  const q = p.toString();
  return `/news?${q || "src=guardian"}`;
}

export function guardianHubNavigateParams(
  section: GuardianListSection,
  current: URLSearchParams,
): URLSearchParams {
  const p = new URLSearchParams(current.toString());
  p.set("src", "guardian");
  p.delete("gtab");
  p.delete("category");
  if (section === "world") p.delete("gsection");
  else p.set("gsection", section);
  return p;
}

/**
 * Fetch from the Guardian Content API and return normalized items.
 * Throws on network / upstream errors — callers should `.catch(() => [])`.
 */
export async function fetchGuardianListItems(
  section: GuardianListSection,
  pageSize = 30,
): Promise<GuardianListItem[]> {
  const key = process.env.GUARDIAN_API_KEY?.trim();
  if (!key) throw new Error("GUARDIAN_API_KEY not set");

  const guardianSection = section === "sport" ? "football" : section;
  // Sport over-fetches because the women's-football filter drops a chunk of results.
  const apiPageSize =
    section === "sport" ? Math.min(200, Math.max(pageSize * 2, 36)) : pageSize;

  const u = new URL("https://content.guardianapis.com/search");
  u.searchParams.set("api-key", key);
  u.searchParams.set("section", guardianSection);
  u.searchParams.set("order-by", "newest");
  u.searchParams.set("page-size", String(apiPageSize));
  u.searchParams.set("page", "1");
  u.searchParams.set("show-fields", "thumbnail,trailText");

  const res = await fetch(u.toString(), {
    headers: { Accept: "application/json" },
    // Allow Next.js fetch cache (revalidate every 2 min) so parallel
    // server-component renders don't double-hit the Guardian API.
    next: { revalidate: 120 },
  });

  if (!res.ok) throw new Error(`Guardian API ${res.status}`);

  const rawText = await res.text();
  const json = JSON.parse(rawText) as GuardianSearchEnvelope;
  const envelope = json.response;
  if (envelope?.status === "error") throw new Error(envelope.message ?? "Guardian API error");

  const raw = envelope?.results ?? [];
  let items: GuardianListItem[] = raw
    .filter((r) => r.webUrl && r.webTitle)
    .map((r) => ({
      id: r.id ?? r.webUrl!,
      webTitle: r.webTitle!,
      webUrl: r.webUrl!,
      webPublicationDate: r.webPublicationDate ?? "",
      thumbnailUrl:
        typeof r.fields?.thumbnail === "string"
          ? r.fields.thumbnail.trim() || null
          : null,
      trailText:
        typeof r.fields?.trailText === "string" ? stripHtml(r.fields.trailText) : null,
    }));

  if (section === "sport") {
    items = items
      .filter(
        (item) =>
          !isWomensFootballHeadline({
            id: item.id,
            title: item.webTitle,
            link: item.webUrl,
            publishedAt: item.webPublicationDate,
            summary: item.trailText ?? "",
            thumbnailUrl: item.thumbnailUrl,
          }),
      )
      .slice(0, pageSize);
  }

  return items;
}
