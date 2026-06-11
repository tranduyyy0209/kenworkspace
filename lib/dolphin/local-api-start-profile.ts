import { chromium } from "playwright-core";
import { DOLPHIN_API_TOKEN_ENV } from "@/lib/dolphin/constants";
import {
  clearDolphinLocalSessionTokenCache,
  describeDolphinLocalApiFailure,
  DOLPHIN_LOCAL_SESSION_HEADER,
  resolveDolphinLocalSessionToken,
} from "@/lib/dolphin/dolphin-local-session-token";
import {
  dolphinLocalApiV1Base,
  fetchDolphinLocalApi,
  localApiOriginLabel,
} from "@/lib/dolphin/local-api-origin";

export type StartDolphinBrowserProfileResult = {
  wsEndpoint: string;
  /** Profile was already running — attached to existing browser, did not relaunch. */
  reusedRunningProfile?: boolean;
  /** @deprecated No longer set — zombie recovery was removed (manual stop in Anty instead). */
  recoveredZombieProfile?: boolean;
};

export type AttachDolphinBrowserProfileOptions = {
  /** Client-cached CDP URL from a prior successful run in this browser session. */
  knownWsEndpoint?: string;
  /** Profile is already open in Dolphin — resolve CDP without calling /start when possible. */
  profileAlreadyOpen?: boolean;
  /** Shorter CDP discovery for login open-tab (avoid 60s+ idle poll before /start). */
  fastAttach?: boolean;
};

export const START_PROFILE_RETRY_ATTEMPTS = 3;
export const START_PROFILE_RETRY_DELAY_MS = 2_000;
export const START_PROFILE_NOT_FOUND_DELAY_MS = 4_000;
export const START_PROFILE_INIT_CONNECTION_DELAY_MS = 4_000;
/** Poll Local API / CDP while Dolphin browser is still booting after initConnectionError. */
export const DOLPHIN_CDP_POLL_INTERVAL_MS = 1_500;
export const DOLPHIN_CDP_READY_TIMEOUT_MS = 90_000;
export const DOLPHIN_CDP_READY_FAST_TIMEOUT_MS = 45_000;
export const DOLPHIN_CDP_CONNECT_TIMEOUT_MS = 10_000;
export const DOLPHIN_CDP_ALREADY_OPEN_POLL_MS = 6_000;

/** Set-Cookie from login-with-token — Node fetch does not keep a jar automatically. */
let localApiSessionCookie: string | null = null;

function sessionCookiesFromResponse(res: Response): string {
  const parts: string[] = [];
  if (typeof res.headers.getSetCookie === "function") {
    for (const sc of res.headers.getSetCookie()) {
      const nv = sc.split(";")[0]?.trim();
      if (nv) parts.push(nv);
    }
  } else {
    const raw = res.headers.get("set-cookie");
    if (raw) {
      for (const sc of raw.split(/,(?=\s*[^;,]+=)/)) {
        const nv = sc.split(";")[0]?.trim();
        if (nv) parts.push(nv);
      }
    }
  }
  return parts.join("; ");
}

function applyDolphinLocalAuthHeaders(headers: Headers): void {
  if (localApiSessionCookie) {
    headers.set("Cookie", localApiSessionCookie);
  }
  const sessionToken = resolveDolphinLocalSessionToken();
  if (sessionToken) {
    headers.set(DOLPHIN_LOCAL_SESSION_HEADER, sessionToken);
  }
}

/** Authenticated Local API fetch (login-with-token + X-Anty-Session-Token). */
export async function fetchDolphinLocalApiWithSession(
  url: string,
  init?: RequestInit,
): Promise<Response> {
  await authenticateDolphinLocalApi();
  const headers = new Headers(init?.headers);
  applyDolphinLocalAuthHeaders(headers);
  let res = await fetchDolphinLocalApi(url, { ...init, headers });

  if (res.status === 401) {
    localApiSessionCookie = null;
    clearDolphinLocalSessionTokenCache();
    await authenticateDolphinLocalApi(true);
    const retryHeaders = new Headers(init?.headers);
    applyDolphinLocalAuthHeaders(retryHeaders);
    res = await fetchDolphinLocalApi(url, { ...init, headers: retryHeaders });
  }

  return res;
}

/** Throw a clear error when Local API returns 403 feature_disabled etc. */
export async function assertDolphinLocalApiOk(
  res: Response,
  context: string,
): Promise<void> {
  if (res.ok) return;
  const body = await res.text().catch(() => "");
  throw new Error(
    `${context}: ${describeDolphinLocalApiFailure(res.status, body)}`,
  );
}

export async function authenticateDolphinLocalApi(
  force = false,
): Promise<void> {
  if (!force && localApiSessionCookie) return;
  const token = process.env[DOLPHIN_API_TOKEN_ENV]?.trim();
  if (!token) {
    throw new Error(
      `${DOLPHIN_API_TOKEN_ENV} env var is not set. Add it to .env.local and restart the dev server.`,
    );
  }
  const base = dolphinLocalApiV1Base();
  const url = `${base}/auth/login-with-token`;
  let res: Response;
  try {
    res = await fetchDolphinLocalApi(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
      cache: "no-store",
    });
  } catch (err) {
    throw new Error(
      `Cannot reach Dolphin Local API at ${localApiOriginLabel()}. Is the Dolphin Anty desktop app running and is Local API enabled? (${
        err instanceof Error ? err.message : "fetch failed"
      })`,
    );
  }
  if (!res.ok) {
    const ct = res.headers.get("content-type") ?? "";
    const body = await res.text().catch(() => "");
    const looksLikeNext404 =
      ct.includes("text/html") &&
      (body.includes("This page could not be found") ||
        body.includes("missing required error components") ||
        body.includes("<title") ||
        body.includes("__NEXT_DATA__"));
    if (res.status === 401) {
      throw new Error(
        `Dolphin Local API rejected your token (401). Make sure Dolphin Anty desktop is logged into the SAME account/team as the token, then regenerate the API token (Dolphin panel → API), update ${DOLPHIN_API_TOKEN_ENV}, and restart BOTH Dolphin Anty + your Next dev server.${
          body ? ` Response: ${body.slice(0, 300)}` : ""
        }`,
      );
    }
    if (looksLikeNext404) {
      throw new Error(
        `Dolphin Local API auth failed (HTTP ${res.status}) but the response looks like a Next.js HTML page, not Dolphin. Common causes: (1) ${"DOLPHIN_LOCAL_API_ORIGIN"} points at your app URL/port by mistake; (2) another process (often Next.js on 127.0.0.1:3001) is stealing localhost while Dolphin listens on all interfaces — try DOLPHIN_LOCAL_API_ORIGIN=http://[::1]:3001 or run \`lsof -iTCP:3001 -sTCP:LISTEN\` and stop the wrong listener.\n\nTried URL: ${url}`,
      );
    }
    throw new Error(
      `Dolphin Local API auth failed (HTTP ${res.status}). The token may be invalid or your Dolphin plan may not include Cloud sync.${
        body ? ` - ${body.slice(0, 300)}` : ""
      }`,
    );
  }
  localApiSessionCookie = sessionCookiesFromResponse(res);
  if (!resolveDolphinLocalSessionToken()) {
    const dirHint =
      process.platform === "darwin"
        ? "~/Library/Application Support/dolphin_anty/Session Storage"
        : "Dolphin Anty user-data Session Storage";
    throw new Error(
      `Dolphin Local API login succeeded but no session token was found. Quit and reopen Dolphin Anty (logged into the same account as ${DOLPHIN_API_TOKEN_ENV}), enable Local API in Settings, then retry. If it persists, set ${"DOLPHIN_LOCAL_SESSION_TOKEN"} in .env (token is in ${dirHint}).`,
    );
  }
}

export async function materializeDolphinBrowserProfile(
  profileId: string,
): Promise<void> {
  const url = `${dolphinLocalApiV1Base()}/browser_profiles/${profileId}`;
  try {
    await fetchDolphinLocalApiWithSession(url, { cache: "no-store" });
  } catch {
    // best-effort — start will fail with clearer error if not reachable
  }
}

function normalizeDolphinWsEndpoint(
  wsEndpoint: string,
  port?: number,
): string {
  if (wsEndpoint.startsWith("ws://") || wsEndpoint.startsWith("wss://")) {
    return wsEndpoint;
  }
  if (!port) {
    throw new Error("Automation port missing from Dolphin response.");
  }
  return `ws://127.0.0.1:${port}/${wsEndpoint.replace(/^\/+/, "")}`;
}

/** Dolphin Local API error when the profile process is still up. */
export function isDolphinProfileAlreadyRunningError(
  status: number,
  body: string,
): boolean {
  const b = body.toLowerCase();
  return (
    /profile\s+id\s+is\s+already\s+running/i.test(body) ||
    /profile\s+is\s+already\s+running/i.test(body) ||
    /already\s+(running|started|open|launched)/i.test(body) ||
    /browser\s+profile\s+.*\s+running/i.test(body) ||
    /e_browser.*running/i.test(b) ||
    (status === 400 && /running/i.test(b)) ||
    (status === 409 && /running/i.test(b)) ||
    (status === 500 && /already\s+running/i.test(b))
  );
}

function extractAutomationFromPayload(
  data: unknown,
): { wsEndpoint: string; port?: number } | null {
  if (!data || typeof data !== "object") return null;
  const record = data as Record<string, unknown>;
  const automation = record.automation;
  if (automation && typeof automation === "object") {
    const a = automation as Record<string, unknown>;
    const ws = a.wsEndpoint;
    const port = typeof a.port === "number" ? a.port : undefined;
    if (typeof ws === "string" && ws.length > 0) {
      return { wsEndpoint: ws, port };
    }
  }
  const directWs = record.wsEndpoint ?? record.ws_endpoint;
  const port =
    typeof record.port === "number"
      ? record.port
      : typeof record.automationPort === "number"
        ? record.automationPort
        : undefined;
  if (typeof directWs === "string" && directWs.length > 0) {
    return { wsEndpoint: directWs, port };
  }
  return null;
}

function deepFindAutomationInJson(
  node: unknown,
  depth = 0,
): { wsEndpoint: string; port?: number } | null {
  if (depth > 8 || node == null) return null;
  const direct = extractAutomationFromPayload(node);
  if (direct) return direct;
  if (typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = deepFindAutomationInJson(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  for (const value of Object.values(node as Record<string, unknown>)) {
    const found = deepFindAutomationInJson(value, depth + 1);
    if (found) return found;
  }
  return null;
}

async function verifyDolphinWsEndpoint(
  wsEndpoint: string,
  connectTimeoutMs = DOLPHIN_CDP_CONNECT_TIMEOUT_MS,
): Promise<boolean> {
  try {
    const browser = await chromium.connectOverCDP(wsEndpoint, {
      timeout: connectTimeoutMs,
    });
    void browser.contexts();
    // Do not browser.close() — on Dolphin CDP that shuts down the profile window.
    return true;
  } catch {
    return false;
  }
}

/** Poll until profile automation port responds on CDP (browser still booting). */
async function pollForRunningProfileAutomation(
  profileId: string,
  maxMs = DOLPHIN_CDP_READY_TIMEOUT_MS,
): Promise<string | null> {
  const deadline = Date.now() + maxMs;
  while (Date.now() < deadline) {
    const ws = await fetchRunningProfileAutomation(profileId);
    if (ws) return ws;
    await new Promise<void>((r) => setTimeout(r, DOLPHIN_CDP_POLL_INTERVAL_MS));
  }
  return null;
}

/** Wait until a ws endpoint (or refreshed port from Local API) accepts CDP. */
async function waitForVerifiedWsEndpoint(
  profileId: string,
  wsEndpoint: string,
  maxMs = DOLPHIN_CDP_READY_TIMEOUT_MS,
): Promise<string> {
  const deadline = Date.now() + maxMs;
  let candidate = wsEndpoint;
  while (Date.now() < deadline) {
    if (await verifyDolphinWsEndpoint(candidate)) return candidate;
    const fromApi = await fetchRunningProfileAutomation(profileId);
    if (fromApi) candidate = fromApi;
    await new Promise<void>((r) => setTimeout(r, DOLPHIN_CDP_POLL_INTERVAL_MS));
  }
  throw new Error(
    `Dolphin profile ${profileId} started but CDP did not become ready within ${Math.round(maxMs / 1000)}s.`,
  );
}

async function fetchRunningProfileAutomation(
  profileId: string,
): Promise<string | null> {
  const id = encodeURIComponent(profileId.trim());
  const base = dolphinLocalApiV1Base();
  const paths = [
    `/browser_profiles/${id}`,
    `/browser_profiles/${id}/automation`,
    `/browser_profiles/${id}/active`,
  ];
  for (const path of paths) {
    try {
      const res = await fetchDolphinLocalApiWithSession(`${base}${path}`, {
        cache: "no-store",
      });
      if (!res.ok) continue;
      const data: unknown = await res.json().catch(() => null);
      const found = deepFindAutomationInJson(data);
      if (!found) continue;
      const ws = normalizeDolphinWsEndpoint(found.wsEndpoint, found.port);
      if (await verifyDolphinWsEndpoint(ws)) return ws;
    } catch {
      /* try next path */
    }
  }

  try {
    const res = await fetchDolphinLocalApiWithSession(
      `${base}/browser_profiles?limit=200`,
      { cache: "no-store" },
    );
    if (!res.ok) return null;
    const data: unknown = await res.json().catch(() => null);
    const rows = Array.isArray(data)
      ? data
      : data && typeof data === "object"
        ? ((data as Record<string, unknown>).data ??
          (data as Record<string, unknown>).browserProfiles ??
          (data as Record<string, unknown>).browser_profiles)
        : null;
    if (!Array.isArray(rows)) return null;
    const idStr = profileId.trim();
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const r = row as Record<string, unknown>;
      const rowId = String(r.id ?? r.browserProfileId ?? r.profileId ?? "");
      if (rowId !== idStr) continue;
      const found = deepFindAutomationInJson(row);
      if (!found) continue;
      const ws = normalizeDolphinWsEndpoint(found.wsEndpoint, found.port);
      if (await verifyDolphinWsEndpoint(ws)) return ws;
    }
  } catch {
    /* ignore */
  }
  return null;
}

function parseDolphinStartFailureBody(body: string): {
  message?: string;
  error?: string;
  success?: boolean;
} | null {
  const t = body.trim();
  if (!t) return null;
  try {
    const json = JSON.parse(t) as unknown;
    if (!json || typeof json !== "object") return null;
    const obj = json as Record<string, unknown>;
    const success = typeof obj.success === "boolean" ? obj.success : undefined;
    const message =
      typeof obj.message === "string"
        ? obj.message
        : typeof obj.error === "string"
          ? obj.error
          : undefined;
    const error =
      typeof obj.error === "string"
        ? obj.error
        : typeof obj.detail === "string"
          ? obj.detail
          : undefined;
    if (success === undefined && !message && !error) return null;
    return { success, message, error };
  } catch {
    return null;
  }
}

function isDolphinInitConnectionError(body: string): boolean {
  const parsed = parseDolphinStartFailureBody(body);
  const msg = (parsed?.message ?? "").toLowerCase();
  const err = (parsed?.error ?? "").toLowerCase();
  const raw = body.toLowerCase();
  return (
    msg.includes("initconnectionerror") ||
    raw.includes("initconnectionerror") ||
    err.includes("operation timed out") ||
    raw.includes("operation timed out") ||
    raw.includes("timed out")
  );
}

function formatDolphinAttachDetail(lastError: { status: number; body: string }): string {
  const parsed = parseDolphinStartFailureBody(lastError.body);
  const pieces: string[] = [`HTTP ${lastError.status}`];
  if (parsed?.message) pieces.push(parsed.message);
  // If `message` is a short code (e.g. initConnectionError) include `error` too.
  if (parsed?.error && parsed.error !== parsed.message) {
    pieces.push(parsed.error);
  }
  const compact = pieces.filter(Boolean).join(" - ");
  if (compact && compact !== `HTTP ${lastError.status}`) return compact;
  const raw = lastError.body.trim();
  if (!raw) return `HTTP ${lastError.status}`;
  return `${`HTTP ${lastError.status}`} - ${raw.slice(0, 280)}`;
}

async function startProfileOnce(profileId: string): Promise<
  | { ok: true; wsEndpoint: string; port?: number }
  | { ok: false; status: number; body: string }
> {
  const url = `${dolphinLocalApiV1Base()}/browser_profiles/${profileId}/start?automation=1`;
  let res: Response;
  try {
    res = await fetchDolphinLocalApiWithSession(url, { cache: "no-store" });
  } catch (err) {
    throw new Error(
      `Cannot reach Dolphin Local API at ${localApiOriginLabel()}. Is the Dolphin Anty desktop app running and is Local API enabled? (${
        err instanceof Error ? err.message : "fetch failed"
      })`,
    );
  }
  if (!res.ok) {
    let body = "";
    try {
      body = (await res.text()).slice(0, 500);
    } catch {
      /* empty */
    }
    return { ok: false, status: res.status, body };
  }
  const data = (await res.json()) as {
    success?: boolean;
    automation?: { port?: number; wsEndpoint?: string };
  };
  if (!data.success) {
    return {
      ok: false,
      status: 200,
      body: JSON.stringify(data).slice(0, 500),
    };
  }
  const port = data.automation?.port;
  const wsEndpoint = data.automation?.wsEndpoint;
  if (!wsEndpoint) {
    return {
      ok: false,
      status: 200,
      body: "Dolphin did not return automation.wsEndpoint",
    };
  }
  return { ok: true, wsEndpoint, port };
}

async function reuseRunningDolphinProfile(
  profileId: string,
  lastError: { status: number; body: string } | null,
  opts?: AttachDolphinBrowserProfileOptions,
): Promise<StartDolphinBrowserProfileResult | null> {
  const status = lastError?.status ?? 0;
  const body = lastError?.body ?? "";
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(body) as unknown;
  } catch {
    /* not JSON */
  }
  const embedded = deepFindAutomationInJson(parsed);
  if (embedded) {
    const ws = normalizeDolphinWsEndpoint(embedded.wsEndpoint, embedded.port);
    if (await verifyDolphinWsEndpoint(ws)) {
      return { wsEndpoint: ws, reusedRunningProfile: true };
    }
  }

  if (!isDolphinProfileAlreadyRunningError(status, body)) return null;

  const fromApi = await fetchRunningProfileAutomation(profileId);
  if (fromApi) {
    return { wsEndpoint: fromApi, reusedRunningProfile: true };
  }

  const retry = await startProfileOnce(profileId);
  if (retry.ok) {
    return {
      wsEndpoint: normalizeDolphinWsEndpoint(retry.wsEndpoint, retry.port),
      reusedRunningProfile: true,
    };
  }

  if (opts?.profileAlreadyOpen) return null;

  return null;
}

/**
 * Attach Playwright/CDP to a profile: reuse client cache, running profile, or fresh start.
 * Used by login, warm-profile, start-profile, and paired Preply flows.
 */
async function attachDolphinBrowserProfileInner(
  profileId: string,
  opts?: AttachDolphinBrowserProfileOptions,
): Promise<StartDolphinBrowserProfileResult> {
  const known = opts?.knownWsEndpoint?.trim();
  if (known) {
    if (await verifyDolphinWsEndpoint(known)) {
      return { wsEndpoint: known, reusedRunningProfile: true };
    }
    const polledKnown = await pollForRunningProfileAutomation(
      profileId,
      opts?.fastAttach ? DOLPHIN_CDP_ALREADY_OPEN_POLL_MS : 18_000,
    );
    if (polledKnown) {
      return { wsEndpoint: polledKnown, reusedRunningProfile: true };
    }
    // Stale cache — fall through to Local API attach / zombie recovery.
  }

  if (opts?.profileAlreadyOpen) {
    const runningWs = await fetchRunningProfileAutomation(profileId);
    if (runningWs) {
      return { wsEndpoint: runningWs, reusedRunningProfile: true };
    }
    const pollMs = opts.fastAttach
      ? DOLPHIN_CDP_ALREADY_OPEN_POLL_MS
      : 18_000;
    const polled = await pollForRunningProfileAutomation(profileId, pollMs);
    if (polled) {
      return { wsEndpoint: polled, reusedRunningProfile: true };
    }
    /**
     * "Assume open" is a hint — profile may be closed. Start via Local API
     * instead of polling CDP for a full minute.
     */
    return startDolphinBrowserProfile(profileId, opts);
  }

  return startDolphinBrowserProfile(profileId, opts);
}

export async function attachDolphinBrowserProfile(
  profileId: string,
  opts?: AttachDolphinBrowserProfileOptions,
): Promise<StartDolphinBrowserProfileResult> {
  try {
    return await attachDolphinBrowserProfileInner(profileId, opts);
  } catch (err) {
    if (!isDolphinCdpStuckError(err)) throw err;
    await stopDolphinBrowserProfileLoose(profileId);
    await new Promise<void>((r) => setTimeout(r, 1_200));
    return attachDolphinBrowserProfileInner(profileId, {
      ...opts,
      knownWsEndpoint: undefined,
      profileAlreadyOpen: false,
    });
  }
}

/**
 * Starts a Dolphin Anty browser profile via Local API (`…/start?automation=1`).
 * Dolphin desktop must be running with Local API enabled.
 * If the profile is already running, reuses its CDP endpoint instead of failing.
 */
export async function startDolphinBrowserProfile(
  profileId: string,
  opts?: AttachDolphinBrowserProfileOptions,
): Promise<StartDolphinBrowserProfileResult> {
  const cdpReadyMs = opts?.fastAttach
    ? DOLPHIN_CDP_READY_FAST_TIMEOUT_MS
    : DOLPHIN_CDP_READY_TIMEOUT_MS;

  const existing = await fetchRunningProfileAutomation(profileId);
  if (existing) {
    return { wsEndpoint: existing, reusedRunningProfile: true };
  }

  let lastError: { status: number; body: string } | null = null;
  for (let attempt = 1; attempt <= START_PROFILE_RETRY_ATTEMPTS; attempt++) {
    const result = await startProfileOnce(profileId);
    if (result.ok) {
      const ws = normalizeDolphinWsEndpoint(result.wsEndpoint, result.port);
      try {
        const verified = await waitForVerifiedWsEndpoint(
          profileId,
          ws,
          cdpReadyMs,
        );
        return { wsEndpoint: verified };
      } catch (cdpErr) {
        lastError = {
          status: 200,
          body:
            cdpErr instanceof Error
              ? cdpErr.message
              : "CDP not ready after successful start",
        };
        const polled = await pollForRunningProfileAutomation(
          profileId,
          opts?.fastAttach ? 20_000 : 30_000,
        );
        if (polled) {
          return { wsEndpoint: polled, reusedRunningProfile: true };
        }
        break;
      }
    }

    if (!result.ok) {
      lastError = { status: result.status, body: result.body };
    }

    const reused = await reuseRunningDolphinProfile(profileId, lastError, opts);
    if (reused) return reused;

    if (
      lastError &&
      isDolphinProfileAlreadyRunningError(lastError.status, lastError.body)
    ) {
      break;
    }

    // initConnectionError: Dolphin often still booting the browser — poll before /start again.
    if (!result.ok && isDolphinInitConnectionError(result.body)) {
      const polled = await pollForRunningProfileAutomation(
        profileId,
        cdpReadyMs,
      );
      if (polled) {
        return { wsEndpoint: polled, reusedRunningProfile: true };
      }
      if (attempt < START_PROFILE_RETRY_ATTEMPTS) {
        await new Promise((r) =>
          setTimeout(
            r,
            START_PROFILE_INIT_CONNECTION_DELAY_MS + attempt * 1_000,
          ),
        );
        continue;
      }
    }

    if (
      !result.ok &&
      (result.status === 404 || result.status === 500) &&
      /basic browser profile not found/i.test(result.body) &&
      attempt < START_PROFILE_RETRY_ATTEMPTS
    ) {
      await new Promise((r) =>
        setTimeout(r, START_PROFILE_NOT_FOUND_DELAY_MS),
      );
      continue;
    }
    if (!result.ok && result.status >= 500 && attempt < START_PROFILE_RETRY_ATTEMPTS) {
      await new Promise((r) => setTimeout(r, START_PROFILE_RETRY_DELAY_MS));
      continue;
    }
    break;
  }

  const finalPoll = await pollForRunningProfileAutomation(
    profileId,
    cdpReadyMs,
  );
  if (finalPoll) {
    return { wsEndpoint: finalPoll, reusedRunningProfile: true };
  }

  const detail = lastError ? ` - ${formatDolphinAttachDetail(lastError)}` : "";
  const stuckRunning =
    lastError &&
    isDolphinProfileAlreadyRunningError(lastError.status, lastError.body);

  if (stuckRunning) {
    await stopDolphinBrowserProfileLoose(profileId);
    await new Promise<void>((r) => setTimeout(r, 1_200));
    const afterStopPoll = await pollForRunningProfileAutomation(
      profileId,
      cdpReadyMs,
    );
    if (afterStopPoll) {
      return { wsEndpoint: afterStopPoll, reusedRunningProfile: true };
    }
    const restart = await startProfileOnce(profileId);
    if (restart.ok) {
      const ws = normalizeDolphinWsEndpoint(restart.wsEndpoint, restart.port);
      try {
        const verified = await waitForVerifiedWsEndpoint(
          profileId,
          ws,
          cdpReadyMs,
        );
        return { wsEndpoint: verified };
      } catch {
        const polled = await pollForRunningProfileAutomation(
          profileId,
          cdpReadyMs,
        );
        if (polled) {
          return { wsEndpoint: polled, reusedRunningProfile: true };
        }
      }
    }
  }

  throw new Error(
    stuckRunning
      ? `Dolphin profile ${profileId} is already running but automation (CDP) is not responding.${detail} Stopped and retried once — stop it manually in Dolphin Anty if it still fails, wait a few seconds, then try again.`
      : `Dolphin Local API could not attach to profile ${profileId} after ${START_PROFILE_RETRY_ATTEMPTS} attempt(s).${detail} If it still fails, stop other running Dolphin profiles to reduce load, then try again.`,
  );
}

/** Profile process is up but CDP/automation port is dead — safe to stop once and retry. */
export function isDolphinCdpStuckError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /already running but automation/i.test(msg);
}

/**
 * Stops a locally running Dolphin profile so another can start (Local API
 * `GET …/browser_profiles/{id}/stop`). Idempotent if already stopped.
 */
export async function stopDolphinBrowserProfile(profileId: string): Promise<void> {
  const id = encodeURIComponent(profileId.trim());
  const url = `${dolphinLocalApiV1Base()}/browser_profiles/${id}/stop`;
  let res: Response;
  try {
    res = await fetchDolphinLocalApiWithSession(url, { method: "GET", cache: "no-store" });
  } catch (err) {
    throw new Error(
      `Cannot reach Dolphin Local API at ${localApiOriginLabel()} to stop profile. (${
        err instanceof Error ? err.message : "fetch failed"
      })`,
    );
  }
  if (res.ok) return;
  if (res.status === 404) return;
  let body = "";
  try {
    body = (await res.text()).slice(0, 400);
  } catch {
    /* empty */
  }
  throw new Error(
    `Dolphin stop profile failed (HTTP ${res.status}).${body ? ` ${body}` : ""}`,
  );
}

/** Best-effort stop (never throws); use after partial failures or retries. */
export async function stopDolphinBrowserProfileLoose(
  profileId: string,
): Promise<void> {
  try {
    await stopDolphinBrowserProfile(profileId);
  } catch {
    /* ignore */
  }
}

/**
 * Sequential starts without stopping existing profiles first. Use when tutor
 * may already be running from an earlier staggered open.
 */
export async function startDolphinBrowserProfilePairSequential(params: {
  tutorProfileId: string;
  studentProfileId: string;
}): Promise<{ tutorWsEndpoint: string; studentWsEndpoint: string }> {
  const { tutorProfileId, studentProfileId } = params;
  const tutorWsEndpoint =
    (await startDolphinBrowserProfile(tutorProfileId)).wsEndpoint;
  await new Promise<void>((r) => setTimeout(r, 900));
  const studentWsEndpoint =
    (await startDolphinBrowserProfile(studentProfileId)).wsEndpoint;
  return { tutorWsEndpoint, studentWsEndpoint };
}

/**
 * Starts two Dolphin profiles. Tries **parallel** starts first; if that fails,
 * stops both (best-effort), waits briefly, then starts **sequentially** (tutor
 * then student) once. Handles Dolphin Local API quirks where only one start
 * is accepted at a time.
 */
export async function startDolphinBrowserProfilePair(params: {
  tutorProfileId: string;
  studentProfileId: string;
}): Promise<{ tutorWsEndpoint: string; studentWsEndpoint: string }> {
  const { tutorProfileId, studentProfileId } = params;

  async function stopBothLoose(): Promise<void> {
    await Promise.all([
      stopDolphinBrowserProfileLoose(tutorProfileId),
      stopDolphinBrowserProfileLoose(studentProfileId),
    ]);
  }

  try {
    const [tutorWsEndpoint, studentWsEndpoint] = await Promise.all([
      startDolphinBrowserProfile(tutorProfileId).then((r) => r.wsEndpoint),
      startDolphinBrowserProfile(studentProfileId).then((r) => r.wsEndpoint),
    ]);
    return { tutorWsEndpoint, studentWsEndpoint };
  } catch (parallelErr) {
    const parallelMsg =
      parallelErr instanceof Error ? parallelErr.message : String(parallelErr);

    try {
      const tutorWsEndpoint =
        (await startDolphinBrowserProfile(tutorProfileId)).wsEndpoint;
      await new Promise<void>((r) => setTimeout(r, 900));
      const studentWsEndpoint =
        (await startDolphinBrowserProfile(studentProfileId)).wsEndpoint;
      return { tutorWsEndpoint, studentWsEndpoint };
    } catch (seqErr) {
      await stopBothLoose();
      await new Promise<void>((r) => setTimeout(r, 900));
      try {
        const tutorWsEndpoint =
          (await startDolphinBrowserProfile(tutorProfileId)).wsEndpoint;
        const studentWsEndpoint =
          (await startDolphinBrowserProfile(studentProfileId)).wsEndpoint;
        return { tutorWsEndpoint, studentWsEndpoint };
      } catch (seqRetryErr) {
        await stopBothLoose();
        const seqMsg =
          seqRetryErr instanceof Error
            ? seqRetryErr.message
            : String(seqRetryErr);
        const firstSeqMsg =
          seqErr instanceof Error ? seqErr.message : String(seqErr);
        throw new Error(
          `Could not start both Dolphin profiles. Parallel attempt: ${parallelMsg} Sequential retry: ${firstSeqMsg} After stop/restart: ${seqMsg}`,
        );
      }
    }
  }
}
