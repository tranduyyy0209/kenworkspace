/** Client-only: FIFO queue of tutor Anty profile ids for bulk Make visible rotation. */

export const BULK_TUTOR_QUEUE_STORAGE_KEY = "dolphin-bulk-tutor-queue-v1";

export type BulkTutorQueueEntry = {
  profileId: string;
  profileName: string;
  tutorPublicUrl: string;
};

function sortProfileIds(ids: string[]): string[] {
  return [...ids].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

export function loadBulkTutorQueueRemaining(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(BULK_TUTOR_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return sortProfileIds(
      parsed.filter((id): id is string => typeof id === "string" && id.length > 0),
    );
  } catch {
    return [];
  }
}

export function saveBulkTutorQueueRemaining(profileIds: string[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      BULK_TUTOR_QUEUE_STORAGE_KEY,
      JSON.stringify(sortProfileIds(profileIds)),
    );
  } catch {
    /* quota */
  }
}

export function resetBulkTutorQueue(allTutors: BulkTutorQueueEntry[]): void {
  saveBulkTutorQueueRemaining(allTutors.map((t) => t.profileId));
}

/**
 * Next tutor for this bulk run: first remaining in stable order (not random).
 * Ref with `/tutor/{id}` can pin a profile if it is still in the queue.
 */
export function takeNextBulkTutor(
  allTutors: BulkTutorQueueEntry[],
  opts?: {
    preferredProfileId?: string | null;
    preferredTutorPublicUrl?: string | null;
  },
): { picked: BulkTutorQueueEntry; remainingProfileIds: string[] } | null {
  if (allTutors.length === 0) return null;

  const byId = new Map(allTutors.map((t) => [t.profileId, t]));
  let remaining = loadBulkTutorQueueRemaining().filter((id) => byId.has(id));
  if (remaining.length === 0) {
    remaining = sortProfileIds(allTutors.map((t) => t.profileId));
  }

  const preferredId = opts?.preferredProfileId?.trim();
  const preferredUrl = opts?.preferredTutorPublicUrl?.trim();

  let pickId: string | null = null;

  if (preferredId && remaining.includes(preferredId)) {
    pickId = preferredId;
  } else if (preferredUrl) {
    const match = remaining
      .map((id) => byId.get(id)!)
      .find(
        (t) =>
          t.tutorPublicUrl === preferredUrl ||
          preferredUrl.includes(t.tutorPublicUrl) ||
          t.tutorPublicUrl.includes(preferredUrl),
      );
    if (match) pickId = match.profileId;
  }

  if (!pickId) {
    pickId = remaining[0] ?? null;
  }

  if (!pickId || !byId.has(pickId)) return null;

  const picked = byId.get(pickId)!;
  const nextRemaining = remaining.filter((id) => id !== pickId);
  saveBulkTutorQueueRemaining(nextRemaining);

  return { picked, remainingProfileIds: nextRemaining };
}
