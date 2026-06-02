const STORAGE_KEY = "ielts_guest_username";

/** Stable anonymous username for IELTS public save (matches auth username rules). */
export function getOrCreateIeltsGuestUsername(): string {
  if (typeof window === "undefined") {
    return `guest_${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
  }
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored && /^guest_[a-z0-9_]{3,26}$/.test(stored)) return stored;
  const fresh = `guest_${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
  localStorage.setItem(STORAGE_KEY, fresh);
  return fresh;
}
