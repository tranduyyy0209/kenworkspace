import { DOLPHIN_API_TOKEN_ENV } from "@/lib/dolphin/constants";
import {
  dolphinLocalApiV1Base,
  fetchDolphinLocalApi,
  localApiOriginLabel,
} from "@/lib/dolphin/local-api-origin";

export const START_PROFILE_RETRY_ATTEMPTS = 5;
export const START_PROFILE_RETRY_DELAY_MS = 2_000;
export const START_PROFILE_NOT_FOUND_DELAY_MS = 4_000;

export async function authenticateDolphinLocalApi(): Promise<void> {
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
}

export async function materializeDolphinBrowserProfile(
  profileId: string,
): Promise<void> {
  const url = `${dolphinLocalApiV1Base()}/browser_profiles/${profileId}`;
  try {
    await fetchDolphinLocalApi(url, { cache: "no-store" });
  } catch {
    // best-effort — start will fail with clearer error if not reachable
  }
}

async function startProfileOnce(profileId: string): Promise<
  | { ok: true; wsEndpoint: string; port?: number }
  | { ok: false; status: number; body: string }
> {
  const url = `${dolphinLocalApiV1Base()}/browser_profiles/${profileId}/start?automation=1`;
  let res: Response;
  try {
    res = await fetchDolphinLocalApi(url, { cache: "no-store" });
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

/**
 * Starts a Dolphin Anty browser profile via Local API (`…/start?automation=1`).
 * Dolphin desktop must be running with Local API enabled.
 */
export async function startDolphinBrowserProfile(
  profileId: string,
): Promise<{ wsEndpoint: string }> {
  let lastError: { status: number; body: string } | null = null;
  for (let attempt = 1; attempt <= START_PROFILE_RETRY_ATTEMPTS; attempt++) {
    const result = await startProfileOnce(profileId);
    if (result.ok) {
      const { wsEndpoint, port } = result;
      if (wsEndpoint.startsWith("ws://") || wsEndpoint.startsWith("wss://")) {
        return { wsEndpoint };
      }
      if (!port) {
        throw new Error("Automation port missing from Dolphin response.");
      }
      return {
        wsEndpoint: `ws://127.0.0.1:${port}/${wsEndpoint.replace(/^\/+/, "")}`,
      };
    }
    lastError = { status: result.status, body: result.body };
    if (
      (result.status === 404 || result.status === 500) &&
      /basic browser profile not found/i.test(result.body) &&
      attempt < START_PROFILE_RETRY_ATTEMPTS
    ) {
      await new Promise((r) =>
        setTimeout(r, START_PROFILE_NOT_FOUND_DELAY_MS),
      );
      continue;
    }
    if (result.status >= 500 && attempt < START_PROFILE_RETRY_ATTEMPTS) {
      await new Promise((r) => setTimeout(r, START_PROFILE_RETRY_DELAY_MS));
      continue;
    }
    break;
  }
  const detail = lastError?.body ? ` - ${lastError.body}` : "";
  throw new Error(
    `Dolphin Local API returned HTTP ${lastError?.status ?? "?"} after ${START_PROFILE_RETRY_ATTEMPTS} attempts.${detail} If the error mentions 'basic browser profile not found', wait for Cloud sync in Dolphin Anty, refresh profiles, then try again.`,
  );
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
    res = await fetchDolphinLocalApi(url, { method: "GET", cache: "no-store" });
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
    await stopBothLoose();
    await new Promise<void>((r) => setTimeout(r, 900));

    try {
      const tutorWsEndpoint =
        (await startDolphinBrowserProfile(tutorProfileId)).wsEndpoint;
      const studentWsEndpoint =
        (await startDolphinBrowserProfile(studentProfileId)).wsEndpoint;
      return { tutorWsEndpoint, studentWsEndpoint };
    } catch (seqErr) {
      await stopBothLoose();
      const seqMsg =
        seqErr instanceof Error ? seqErr.message : String(seqErr);
      throw new Error(
        `Could not start both Dolphin profiles. Parallel attempt: ${parallelMsg} Sequential retry: ${seqMsg}`,
      );
    }
  }
}
