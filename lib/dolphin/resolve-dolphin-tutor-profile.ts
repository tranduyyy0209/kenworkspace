import {
  type DolphinBrowserProfileRow,
  listDolphinBrowserProfiles,
  preplyTutorPublicUrlFromDolphinTag,
} from "@/lib/dolphin/dolphin-cloud-list-profiles";
import { preplyTutorIdFromRefLink } from "@/lib/dolphin/parsers";

export type ResolvedDolphinTutor = {
  profileId: string;
  profileName: string;
  tutorPublicUrl: string;
  matchedTag: string;
  /** Set when more than one tutor Anty profile had a Preply tag — we picked one deterministically. */
  skippedOtherTutorProfiles?: number;
};

function tagMatchesTutorUrl(tag: string, tutorPublicUrl: string): boolean {
  const t = tag.trim();
  if (!t) return false;
  if (t === tutorPublicUrl || t.includes(tutorPublicUrl)) return true;
  const fromTag = preplyTutorPublicUrlFromDolphinTag(t);
  return fromTag === tutorPublicUrl;
}

function tutorIdFromPublicUrl(url: string): string | null {
  return url.match(/\/tutor\/(\d{5,12})/i)?.[1] ?? null;
}

function toResolved(
  m: {
    row: DolphinBrowserProfileRow;
    tutorPublicUrl: string;
    matchedTag: string;
  },
  skippedOtherTutorProfiles?: number,
): ResolvedDolphinTutor {
  return {
    profileId: m.row.id,
    profileName: m.row.name,
    tutorPublicUrl: m.tutorPublicUrl,
    matchedTag: m.matchedTag,
    ...(skippedOtherTutorProfiles && skippedOtherTutorProfiles > 0
      ? { skippedOtherTutorProfiles }
      : {}),
  };
}

/** Ref batch mentions this tutor slug (path, `id=7828966`, or substring). */
function profilesImpliedByRefLinks(
  all: Array<{
    row: DolphinBrowserProfileRow;
    tutorPublicUrl: string;
    matchedTag: string;
  }>,
  refLinks: string[],
): typeof all {
  const refs = refLinks.map((r) => r.trim()).filter(Boolean);
  if (refs.length === 0) return [];

  const tutorIdsFromRefs = new Set<string>();
  for (const ref of refs) {
    const fromParser = preplyTutorIdFromRefLink(ref);
    if (fromParser) tutorIdsFromRefs.add(fromParser);
    const embedded = ref.match(/\/tutor\/(\d{5,12})\b/gi);
    if (embedded) {
      for (const m of embedded) {
        const id = m.match(/(\d{5,12})/)?.[1];
        if (id) tutorIdsFromRefs.add(id);
      }
    }
  }

  if (tutorIdsFromRefs.size > 0) {
    const byId = all.filter((p) => {
      const tid = tutorIdFromPublicUrl(p.tutorPublicUrl);
      return tid && tutorIdsFromRefs.has(tid);
    });
    if (byId.length > 0) return byId;
  }

  return all.filter((p) => {
    const tid = tutorIdFromPublicUrl(p.tutorPublicUrl);
    return tid && refs.some((r) => r.includes(tid));
  });
}

/** All Anty profiles whose tags include a `preply.com/…/tutor/{id}` URL (one entry per profile). */
export async function listDolphinProfilesWithPreplyTutorTag(params?: {
  maxPages?: number;
}): Promise<
  Array<{
    row: DolphinBrowserProfileRow;
    tutorPublicUrl: string;
    matchedTag: string;
  }>
> {
  const maxPages = params?.maxPages ?? 15;
  const out: Array<{
    row: DolphinBrowserProfileRow;
    tutorPublicUrl: string;
    matchedTag: string;
  }> = [];

  for (let page = 1; page <= maxPages; page++) {
    const rows = await listDolphinBrowserProfiles({ page, limit: 100 });
    if (rows.length === 0) break;
    for (const row of rows) {
      let picked: { tutorPublicUrl: string; matchedTag: string } | null = null;
      for (const tag of row.tags) {
        const tutorPublicUrl = preplyTutorPublicUrlFromDolphinTag(tag);
        if (tutorPublicUrl) {
          picked = { tutorPublicUrl, matchedTag: tag.trim() };
          break;
        }
      }
      if (picked) {
        out.push({ row, ...picked });
      }
    }
    if (rows.length < 100) break;
  }

  out.sort((a, b) => a.row.id.localeCompare(b.row.id, undefined, { numeric: true }));
  return out;
}

/**
 * Pick one tutor Dolphin profile for bulk — stable, never blocks on “many tags”.
 */
export async function resolveDolphinTutorProfile(params?: {
  /** Force this Anty profile id (bulk tutor rotation). */
  preferredProfileId?: string | null;
  preferredTutorPublicUrl?: string | null;
  refLinks?: string[];
  maxPages?: number;
}): Promise<ResolvedDolphinTutor | null> {
  const preferredProfileId = params?.preferredProfileId?.trim() || null;
  const preferred = params?.preferredTutorPublicUrl?.trim() || null;
  const refLinks = params?.refLinks ?? [];
  const all = await listDolphinProfilesWithPreplyTutorTag({
    maxPages: params?.maxPages,
  });

  if (all.length === 0) return null;

  if (preferredProfileId) {
    const byProfile = all.find((p) => p.row.id === preferredProfileId);
    if (byProfile) {
      return toResolved(byProfile, all.length - 1);
    }
    return null;
  }

  if (preferred) {
    const matches = all.filter((p) => tagMatchesTutorUrl(p.matchedTag, preferred));
    if (matches.length >= 1) {
      return toResolved(matches[0]!, matches.length - 1);
    }
    const byUrl = all.filter((p) => p.tutorPublicUrl === preferred);
    if (byUrl.length >= 1) {
      return toResolved(byUrl[0]!, byUrl.length - 1);
    }
    return null;
  }

  if (all.length === 1) {
    return toResolved(all[0]!);
  }

  const implied = profilesImpliedByRefLinks(all, refLinks);
  if (implied.length >= 1) {
    return toResolved(implied[0]!, all.length - 1);
  }

  // Referral-only ref (`id=1779….615`) — stable pick: newest Anty profile id in the list.
  const byNewest = [...all].sort((a, b) =>
    b.row.id.localeCompare(a.row.id, undefined, { numeric: true }),
  );
  return toResolved(byNewest[0]!, all.length - 1);
}

export function formatAmbiguousTutorProfilesMessage(
  profiles: Array<{ row: DolphinBrowserProfileRow; tutorPublicUrl: string }>,
): string {
  return `${profiles.length} tutor Anty profiles have a Preply tag.`;
}
