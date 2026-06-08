import { DOLPHIN_API_BASE, DOLPHIN_API_TOKEN_ENV } from "@/lib/dolphin/constants";

export type DolphinBrowserProfileRow = {
  id: string;
  name: string;
  tags: string[];
};

export function extractDolphinBrowserProfileRows(
  data: unknown,
): DolphinBrowserProfileRow[] {
  const rows = Array.isArray(data)
    ? data
    : data && typeof data === "object"
      ? ((data as Record<string, unknown>).data ??
        (data as Record<string, unknown>).browserProfiles ??
        (data as Record<string, unknown>).browser_profiles)
      : null;
  if (!Array.isArray(rows)) return [];

  const out: DolphinBrowserProfileRow[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    const id = String(r.id ?? r.browserProfileId ?? r.profileId ?? "").trim();
    if (!id) continue;
    const name = String(r.name ?? r.profileName ?? "").trim();
    const rawTags = r.tags;
    const tags = Array.isArray(rawTags)
      ? rawTags.map((t) => String(t).trim()).filter(Boolean)
      : typeof rawTags === "string" && rawTags.trim()
        ? [rawTags.trim()]
        : [];
    out.push({ id, name, tags });
  }
  return out;
}

export async function listDolphinBrowserProfiles(params?: {
  page?: number;
  limit?: number;
}): Promise<DolphinBrowserProfileRow[]> {
  const token = process.env[DOLPHIN_API_TOKEN_ENV]?.trim();
  if (!token) {
    throw new Error(
      `${DOLPHIN_API_TOKEN_ENV} is not set — cannot list Dolphin profiles.`,
    );
  }
  const page = params?.page ?? 1;
  const limit = params?.limit ?? 100;
  const res = await fetch(
    `${DOLPHIN_API_BASE}/browser_profiles?page=${page}&limit=${limit}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    },
  );
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `Dolphin list profiles failed (HTTP ${res.status}).${body ? ` ${body.slice(0, 300)}` : ""}`,
    );
  }
  const data: unknown = await res.json().catch(() => null);
  return extractDolphinBrowserProfileRows(data);
}

/** @deprecated Use `resolveDolphinTutorProfile` — strict tag URL match only. */
export async function findDolphinProfileByPreplyTutorRef(params: {
  tutorPublicUrl: string;
  tutorId?: string;
  maxPages?: number;
}): Promise<DolphinBrowserProfileRow | null> {
  const { resolveDolphinTutorProfile } = await import(
    "@/lib/dolphin/resolve-dolphin-tutor-profile"
  );
  const resolved = await resolveDolphinTutorProfile({
    preferredTutorPublicUrl: params.tutorPublicUrl.trim(),
    maxPages: params.maxPages,
  });
  if (!resolved) return null;
  return {
    id: resolved.profileId,
    name: resolved.profileName,
    tags: [resolved.matchedTag],
  };
}

const PREPLY_TUTOR_TAG_RE =
  /(?:https?:\/\/)?(?:www\.)?preply\.com\/([a-z]{2})\/tutor\/(\d{5,12})\b/i;

/** Tag text like `https://preply.com/en/tutor/7828966` → canonical public URL. */
export function preplyTutorPublicUrlFromDolphinTag(tag: string): string | null {
  const m = tag.trim().match(PREPLY_TUTOR_TAG_RE);
  if (!m) return null;
  return `https://preply.com/${m[1]!.toLowerCase()}/tutor/${m[2]}`;
}

const SUBJECT_TAG_VALUES = [
  "english_general", "english_exam", "vietnamese", "math", "biology",
  "chemistry", "physics", "history", "literature", "computer_science",
  "economics", "accounting", "geography", "art_music",
] as const;
type SubjectTag = (typeof SUBJECT_TAG_VALUES)[number];

/** Scan a Dolphin profile's tags for a subject slug (e.g. `english_general`). */
export function subjectFromDolphinTags(tags: string[]): SubjectTag | null {
  for (const tag of tags) {
    const t = tag.trim().toLowerCase() as SubjectTag;
    if ((SUBJECT_TAG_VALUES as readonly string[]).includes(t)) return t;
  }
  return null;
}

/** @deprecated Use `resolveDolphinTutorProfile`. */
export async function findDolphinProfileWithPreplyTutorTag(params?: {
  maxPages?: number;
}): Promise<{
  row: DolphinBrowserProfileRow;
  tutorPublicUrl: string;
  matchedTag: string;
} | null> {
  const { resolveDolphinTutorProfile } = await import(
    "@/lib/dolphin/resolve-dolphin-tutor-profile"
  );
  const resolved = await resolveDolphinTutorProfile({ maxPages: params?.maxPages });
  if (!resolved) return null;
  return {
    row: {
      id: resolved.profileId,
      name: resolved.profileName,
      tags: [resolved.matchedTag],
    },
    tutorPublicUrl: resolved.tutorPublicUrl,
    matchedTag: resolved.matchedTag,
  };
}
