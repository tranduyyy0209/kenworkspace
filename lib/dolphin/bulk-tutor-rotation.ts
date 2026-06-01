/** Client-only: FIFO queue of Preply tutor ids for bulk Make visible rotation. */

export const BULK_TUTOR_QUEUE_STORAGE_KEY = "dolphin-bulk-tutor-queue-v2";
const BULK_TUTOR_QUEUE_STORAGE_KEY_V1 = "dolphin-bulk-tutor-queue-v1";

export type BulkTutorQueueEntry = {
  profileId: string;
  profileName: string;
  tutorPublicUrl: string;
  subject?: string;
};

export function preplyTutorIdFromPublicUrl(url: string): string | null {
  return url.match(/\/tutor\/(\d{5,12})/i)?.[1] ?? null;
}

export function bulkTutorQueueKey(entry: BulkTutorQueueEntry): string {
  return preplyTutorIdFromPublicUrl(entry.tutorPublicUrl) ?? entry.tutorPublicUrl.trim();
}

function sortKeys(keys: string[]): string[] {
  return [...keys].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

export function uniqueBulkTutorQueueKeys(
  allTutors: BulkTutorQueueEntry[],
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of allTutors) {
    const key = bulkTutorQueueKey(t);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return sortKeys(out);
}

function profilesForQueueKey(
  allTutors: BulkTutorQueueEntry[],
  key: string,
): BulkTutorQueueEntry[] {
  return allTutors
    .filter((t) => bulkTutorQueueKey(t) === key)
    .sort((a, b) =>
      a.profileId.localeCompare(b.profileId, undefined, { numeric: true }),
    );
}

export function loadBulkTutorQueueRemaining(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(BULK_TUTOR_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return sortKeys(
      parsed.filter((id): id is string => typeof id === "string" && id.length > 0),
    );
  } catch {
    return [];
  }
}

export function saveBulkTutorQueueRemaining(tutorKeys: string[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      BULK_TUTOR_QUEUE_STORAGE_KEY,
      JSON.stringify(sortKeys(tutorKeys)),
    );
  } catch {
    /* quota */
  }
}

/** Clear v1 profile-id queue after migrating to tutor-id rotation. */
function clearLegacyProfileQueue(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(BULK_TUTOR_QUEUE_STORAGE_KEY_V1);
  } catch {
    /* ignore */
  }
}

export function resetBulkTutorQueue(allTutors: BulkTutorQueueEntry[]): void {
  saveBulkTutorQueueRemaining(uniqueBulkTutorQueueKeys(allTutors));
  clearLegacyProfileQueue();
}

export function formatBulkTutorOptionLabel(entry: BulkTutorQueueEntry): string {
  const tid = preplyTutorIdFromPublicUrl(entry.tutorPublicUrl);
  const name = entry.profileName.trim() || entry.profileId;
  return tid ? `${name} — tutor/${tid}` : name;
}

/**
 * Next tutor for this bulk run: one Preply tutor per run (not one Anty profile).
 * Manual pick uses `preferredProfileId`. Ref URL pin is opt-in only.
 */
export function takeNextBulkTutor(
  allTutors: BulkTutorQueueEntry[],
  opts?: {
    preferredProfileId?: string | null;
    preferredTutorPublicUrl?: string | null;
  },
): {
  picked: BulkTutorQueueEntry;
  remainingTutorKeys: string[];
  pickedTutorKey: string;
} | null {
  if (allTutors.length === 0) return null;

  const byId = new Map(allTutors.map((t) => [t.profileId, t]));
  const allKeys = new Set(uniqueBulkTutorQueueKeys(allTutors));

  let remaining = loadBulkTutorQueueRemaining().filter((k) => allKeys.has(k));
  if (remaining.length === 0) {
    remaining = uniqueBulkTutorQueueKeys(allTutors);
  }

  const preferredId = opts?.preferredProfileId?.trim();
  const preferredUrl = opts?.preferredTutorPublicUrl?.trim();

  let pickKey: string | null = null;
  let pickProfileId: string | null = null;

  if (preferredId && byId.has(preferredId)) {
    const entry = byId.get(preferredId)!;
    pickKey = bulkTutorQueueKey(entry);
    pickProfileId = preferredId;
  } else if (preferredUrl) {
    const preferredKey =
      preplyTutorIdFromPublicUrl(preferredUrl) ?? preferredUrl;
    if (allKeys.has(preferredKey)) {
      pickKey = preferredKey;
      pickProfileId =
        profilesForQueueKey(allTutors, pickKey)[0]?.profileId ?? null;
    } else {
      const match = allTutors.find(
        (t) =>
          t.tutorPublicUrl === preferredUrl ||
          preferredUrl.includes(t.tutorPublicUrl) ||
          t.tutorPublicUrl.includes(preferredUrl),
      );
      if (match) {
        pickKey = bulkTutorQueueKey(match);
        pickProfileId = match.profileId;
      }
    }
  }

  if (!pickKey) {
    pickKey = remaining[0] ?? null;
    if (pickKey) {
      pickProfileId =
        profilesForQueueKey(allTutors, pickKey)[0]?.profileId ?? null;
    }
  }

  if (!pickKey || !pickProfileId || !byId.has(pickProfileId)) return null;

  const picked = byId.get(pickProfileId)!;
  const nextRemaining = remaining.filter((k) => k !== pickKey);
  saveBulkTutorQueueRemaining(nextRemaining);
  clearLegacyProfileQueue();

  return {
    picked,
    remainingTutorKeys: nextRemaining,
    pickedTutorKey: pickKey,
  };
}
