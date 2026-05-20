import type { Subject } from "@/lib/preply-chat-scenario";
import { SUBJECT_VALUES } from "@/lib/preply-chat-scenario";
import { randInt } from "@/lib/dolphin/human-random";

/**
 * Default filters (price band, sort) — applied on top of any subject slug.
 * No country-of-birth (`CoB`) filter.
 */
export const PREPLY_TUTOR_SEARCH_DEFAULT_QUERY =
  "priceRange=7-20&cf=1&sort=price_lowest" as const;

/**
 * Catalog outreach: `priceRange=y-x&cf=1` with y,x ∈ [3,30] and x > y (Preply uses low–high).
 */
export function randomPreplyCatalogSearchQuery(): string {
  let y = randInt(3, 30);
  let x = randInt(3, 30);
  while (x <= y) {
    y = randInt(3, 30);
    x = randInt(3, 30);
  }
  return `priceRange=${y}-${x}&cf=1`;
}

/**
 * Coherent Preply pairs: `online/{slug}-tutors` search ↔ tutor profile IDs that
 * belong to that catalog (Preply breadcrumbs / “View … tutors” stay consistent).
 */
export const PREPLY_TUTOR_TRACKS = [
  {
    slug: "computer",
    tutorIds: ["7828966", "7577026"],
  },
  {
    slug: "vietnamese",
    tutorIds: ["7580555", "7341344"],
  },
  {
    slug: "physics",
    tutorIds: ["7804994"],
  },
  {
    slug: "accounting",
    tutorIds: ["7316864"],
  },
  {
    slug: "math",
    tutorIds: ["7419271", "7787020"],
  },
  {
    slug: "chemistry",
    tutorIds: ["7793402", "7793282"],
  },
] as const;

export type PreplyTutorTrack = (typeof PREPLY_TUTOR_TRACKS)[number];

/** Maps each `PREPLY_TUTOR_TRACKS.slug` to the `Subject` used for `…/online/{slug}-tutors` URLs. */
const TRACK_SLUG_TO_SUBJECT: Record<PreplyTutorTrack["slug"], Subject> = {
  computer: "computer_science",
  vietnamese: "vietnamese",
  physics: "physics",
  accounting: "accounting",
  math: "math",
  chemistry: "chemistry",
};

export type CoherentPreplyTabSession = {
  subject: Subject;
  /** Same as `PREPLY_ONLINE_TUTOR_SLUG[subject]` for the chosen track. */
  catalogSlug: PreplyTutorTrack["slug"];
  catalogSearchUrl: string;
  tutorProfileUrls: string[];
};

export function tutorProfileUrl(locale: string, tutorId: string): string {
  const lo = (locale.trim().toLowerCase() || "en").slice(0, 5);
  return `https://preply.com/${lo}/tutor/${tutorId.trim()}`;
}

/** Flat union of all profile URLs (locale `en`) — deduped, stable for logs/tests. */
export const PREPLY_TUTOR_PROFILE_POOL: readonly string[] = Array.from(
  new Set(
    PREPLY_TUTOR_TRACKS.flatMap((t) =>
      t.tutorIds.map((id) => tutorProfileUrl("en", id)),
    ),
  ),
);

/**
 * One random catalog (`…/online/{slug}-tutors`) + tutor profile URLs from the
 * **same** track (breadcrumb-consistent). Use this for post-login tabs and warm.
 */
export function pickRandomCoherentPreplyTabSession(
  locale: string,
  tutorTabCount: number,
  query: string = PREPLY_TUTOR_SEARCH_DEFAULT_QUERY,
): CoherentPreplyTabSession {
  const track =
    PREPLY_TUTOR_TRACKS[
      Math.floor(Math.random() * PREPLY_TUTOR_TRACKS.length)
    ]!;
  const subject = TRACK_SLUG_TO_SUBJECT[track.slug];
  const catalogSearchUrl = preplyOnlineTutorSearchUrl(locale, subject, query);
  const tutorProfileUrls =
    tutorTabCount <= 0
      ? []
      : (() => {
          const ids = [...track.tutorIds];
          if (ids.length === 0) return [];
          const n = Math.min(tutorTabCount, ids.length);
          const copy = [...ids];
          const picked: string[] = [];
          for (let k = 0; k < n; k++) {
            const i = Math.floor(Math.random() * copy.length);
            picked.push(copy.splice(i, 1)[0]!);
          }
          return picked.map((id) => tutorProfileUrl(locale, id));
        })();
  return {
    subject,
    catalogSlug: track.slug,
    catalogSearchUrl,
    tutorProfileUrls,
  };
}

/**
 * Pick up to `count` tutor profile URLs from **one** random track so catalog ↔
 * tutor IDs stay aligned (same idea as opening search then a tutor from that list).
 */
export function pickRandomCoherentTutorProfileUrls(
  locale: string,
  count: number,
): string[] {
  return pickRandomCoherentPreplyTabSession(locale, count).tutorProfileUrls;
}

/** Catalog search aligned with a known campaign tutor (bulk create — no random track per student). */
export function coherentPreplyTabSessionForTutorId(
  locale: string,
  tutorId: string,
  query: string = PREPLY_TUTOR_SEARCH_DEFAULT_QUERY,
): CoherentPreplyTabSession {
  const id = tutorId.trim();
  const track = PREPLY_TUTOR_TRACKS.find((t) =>
    (t.tutorIds as readonly string[]).includes(id),
  );
  const slug = track?.slug ?? "computer";
  const subject =
    TRACK_SLUG_TO_SUBJECT[slug as PreplyTutorTrack["slug"]] ??
    "computer_science";
  return {
    subject,
    catalogSlug: slug,
    catalogSearchUrl: preplyOnlineTutorSearchUrl(locale, subject, query),
    tutorProfileUrls: [tutorProfileUrl(locale, id)],
  };
}

/**
 * Path segment before `-tutors` on `https://preply.com/{locale}/online/{segment}-tutors`.
 * `computer_science` uses **`computer`** (Preply URL is `computer-tutors`, not
 * `computer-science-tutors`).
 */
export const PREPLY_ONLINE_TUTOR_SLUG: Record<Subject, string> = {
  english_general: "english",
  english_exam: "english",
  vietnamese: "vietnamese",
  math: "math",
  biology: "biology",
  chemistry: "chemistry",
  physics: "physics",
  history: "history",
  literature: "english",
  computer_science: "computer",
  economics: "economics",
  accounting: "accounting",
  geography: "geography",
  art_music: "music",
};

export function preplyOnlineTutorSearchUrl(
  locale: string,
  subject: Subject,
  query: string = PREPLY_TUTOR_SEARCH_DEFAULT_QUERY,
): string {
  const lo = (locale.trim().toLowerCase() || "en").slice(0, 5);
  const slug = PREPLY_ONLINE_TUTOR_SLUG[subject];
  return `https://preply.com/${lo}/online/${slug}-tutors?${query}`;
}

/** Catalog cold outreach: same slug as pretrial/chat pairs + random price band. */
export function preplyCatalogOutreachUrl(
  locale: string,
  subject: Subject,
): string {
  return preplyOnlineTutorSearchUrl(
    locale,
    subject,
    randomPreplyCatalogSearchQuery(),
  );
}

/** `{slug}-tutors` segment from a Preply catalog URL, or null. */
export function preplyCatalogSlugFromUrl(url: string): string | null {
  try {
    const u = new URL(url);
    const m = u.pathname.match(/\/online\/([^/]+)-tutors\/?$/i);
    return m?.[1]?.toLowerCase() ?? null;
  } catch {
    const m = url.match(/\/online\/([^/?#]+)-tutors/i);
    return m?.[1]?.toLowerCase() ?? null;
  }
}

export function catalogUrlMatchesSubject(url: string, subject: Subject): boolean {
  const slug = preplyCatalogSlugFromUrl(url);
  return slug !== null && slug === PREPLY_ONLINE_TUTOR_SLUG[subject];
}

/** All default search URLs (locale `en`, shared query) — handy for copy-paste or tooling. */
export const PREPLY_SUBJECT_DEFAULT_SEARCH_URLS: Record<Subject, string> =
  Object.fromEntries(
    SUBJECT_VALUES.map((s) => [s, preplyOnlineTutorSearchUrl("en", s)]),
  ) as Record<Subject, string>;

/** Per-subject catalog path (`/online/{slug}-tutors`) — same slugs as chat pairs / pretrial. */
export const PREPLY_SUBJECT_CATALOG_PATHS: Record<Subject, string> =
  Object.fromEntries(
    SUBJECT_VALUES.map((s) => [
      s,
      `/online/${PREPLY_ONLINE_TUTOR_SLUG[s]}-tutors`,
    ]),
  ) as Record<Subject, string>;
