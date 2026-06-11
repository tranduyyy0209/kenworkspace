import {
  clearCachedDolphinWsEndpoint,
  readCachedDolphinWsEndpoint,
  writeCachedDolphinWsEndpoint,
} from "@/lib/dolphin/dolphin-ws-session-cache";

type OpenTabJson =
  | { ok: true; wsEndpoint: string; alreadyLoggedIn?: boolean }
  | { ok: false; reason?: string };

type LoginJson =
  | { ok: true; wsEndpoint?: string; reason?: string }
  | { ok: false; reason?: string; preplyUrl?: string };

/** Open Dolphin + Preply /login immediately (typing happens later). */
export async function openPreplyLoginTab(
  fetchFn: typeof fetch,
  args: {
    profileId: string;
    preplyLocale: string;
    knownWsEndpoint?: string;
    signal?: AbortSignal;
  },
): Promise<OpenTabJson> {
  const res = await fetchFn("/api/dolphin/preply-login/open-tab", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      profileId: args.profileId,
      preplyLocale: args.preplyLocale,
      ...(args.knownWsEndpoint ? { knownWsEndpoint: args.knownWsEndpoint } : {}),
    }),
    signal: args.signal,
  });
  const json = (await res.json().catch(() => null)) as OpenTabJson | null;
  if (res.ok && json?.ok && json.wsEndpoint) {
    writeCachedDolphinWsEndpoint(args.profileId, json.wsEndpoint);
  } else if (
    json &&
    !json.ok &&
    typeof json.reason === "string" &&
    (/automation \(cdp\) is not responding/i.test(json.reason) ||
      /already running/i.test(json.reason))
  ) {
    clearCachedDolphinWsEndpoint(args.profileId);
  }
  return json ?? { ok: false, reason: "Invalid response" };
}

/** Fill credentials + submit after login tab is already open. */
export async function submitPreplyLogin(
  fetchFn: typeof fetch,
  args: {
    profileId: string;
    email: string;
    password: string;
    preplyLocale: string;
    wsEndpoint: string;
    signal?: AbortSignal;
  },
): Promise<{ res: Response; json: LoginJson | null }> {
  const res = await fetchFn("/api/dolphin/preply-login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      profileId: args.profileId,
      email: args.email,
      password: args.password,
      preplyLocale: args.preplyLocale,
      knownWsEndpoint: args.wsEndpoint,
      loginTabOpen: true,
    }),
    signal: args.signal,
  });
  const json = (await res.json().catch(() => null)) as LoginJson | null;
  if (res.ok && json?.ok && json.wsEndpoint) {
    writeCachedDolphinWsEndpoint(args.profileId, json.wsEndpoint);
  }
  return { res, json };
}

export function cachedWsForProfile(profileId: string): string | undefined {
  return readCachedDolphinWsEndpoint(profileId.trim()) ?? undefined;
}
