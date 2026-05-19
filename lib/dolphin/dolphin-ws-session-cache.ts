/** Session-scoped CDP endpoints (same tab session) when Dolphin omits ws on reuse. */

const key = (profileId: string) =>
  `dolphin-ws:${profileId.trim()}`;

export function readCachedDolphinWsEndpoint(
  profileId: string,
): string | undefined {
  if (typeof sessionStorage === "undefined") return undefined;
  try {
    const v = sessionStorage.getItem(key(profileId))?.trim();
    return v && v.length > 0 ? v : undefined;
  } catch {
    return undefined;
  }
}

export function writeCachedDolphinWsEndpoint(
  profileId: string,
  wsEndpoint: string,
): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(key(profileId), wsEndpoint.trim());
  } catch {
    /* quota / private mode */
  }
}

export function clearCachedDolphinWsEndpoint(profileId: string): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.removeItem(key(profileId));
  } catch {
    /* ignore */
  }
}
