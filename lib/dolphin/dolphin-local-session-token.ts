import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const DOLPHIN_LOCAL_SESSION_TOKEN_ENV = "DOLPHIN_LOCAL_SESSION_TOKEN";
export const DOLPHIN_ANTY_SESSION_STORAGE_DIR_ENV =
  "DOLPHIN_ANTY_SESSION_STORAGE_DIR";
export const DOLPHIN_ANTY_USER_DATA_DIR_ENV = "DOLPHIN_ANTY_USER_DATA_DIR";

export const DOLPHIN_LOCAL_SESSION_HEADER = "X-Anty-Session-Token";

type SessionTokenCandidate = {
  mapId: number;
  token: string;
  sourceFile: string;
};

let cachedLocalSessionToken: string | null | undefined;

function dolphinUserDataDir(): string | null {
  const override = process.env[DOLPHIN_ANTY_USER_DATA_DIR_ENV]?.trim();
  if (override) return override;

  const home = os.homedir();
  const candidates: string[] = [];
  if (process.platform === "darwin") {
    candidates.push(
      path.join(home, "Library", "Application Support", "dolphin_anty"),
      path.join(home, "Library", "Application Support", "Dolphin Anty"),
    );
  } else if (process.platform === "win32" && process.env.APPDATA) {
    candidates.push(path.join(process.env.APPDATA, "dolphin_anty"));
  } else {
    const configHome =
      process.env.XDG_CONFIG_HOME ?? path.join(home, ".config");
    const localShare =
      process.env.XDG_DATA_HOME ?? path.join(home, ".local", "share");
    candidates.push(
      path.join(configHome, "dolphin_anty"),
      path.join(configHome, "Dolphin Anty"),
      path.join(localShare, "dolphin_anty"),
    );
  }

  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  return candidates[0] ?? null;
}

function sessionStorageDir(): string | null {
  const override = process.env[DOLPHIN_ANTY_SESSION_STORAGE_DIR_ENV]?.trim();
  if (override) return override;
  const userData = dolphinUserDataDir();
  return userData ? path.join(userData, "Session Storage") : null;
}

function listSessionTokenCandidates(dir: string): SessionTokenCandidate[] {
  if (!fs.existsSync(dir)) return [];

  const files = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isFile() && /\.(log|ldb)$/i.test(path.extname(entry.name)),
    )
    .map((entry) => {
      const fullPath = path.join(dir, entry.name);
      return {
        fullPath,
        name: entry.name,
        mtimeMs: fs.statSync(fullPath).mtimeMs,
      };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs || b.name.localeCompare(a.name));

  const all: SessionTokenCandidate[] = [];
  const regex = /map-(\d+)-sessionToken([\s\S]*?)map-\1-intercom-test/g;

  for (const file of files) {
    const raw = fs.readFileSync(file.fullPath).toString("latin1");
    for (const match of raw.matchAll(regex)) {
      const token = (match[2] ?? "")
        .replace(/\0/g, "")
        .replace(/[^A-Za-z0-9\-_]/g, "");
      if (token.length < 100) continue;
      all.push({
        mapId: Number.parseInt(match[1] ?? "0", 10),
        token,
        sourceFile: file.name,
      });
    }
  }

  const seen = new Set<string>();
  return all
    .sort((a, b) => b.mapId - a.mapId)
    .filter((item) => {
      if (seen.has(item.token)) return false;
      seen.add(item.token);
      return true;
    });
}

/** Clear in-memory Local API session token (call after 401). */
export function clearDolphinLocalSessionTokenCache(): void {
  cachedLocalSessionToken = undefined;
}

/**
 * Dolphin Anty Local API session token (Electron Session Storage).
 * Required as `X-Anty-Session-Token` on protected local endpoints.
 */
export function resolveDolphinLocalSessionToken(): string | null {
  if (cachedLocalSessionToken !== undefined) {
    return cachedLocalSessionToken;
  }

  const fromEnv = process.env[DOLPHIN_LOCAL_SESSION_TOKEN_ENV]?.trim();
  if (fromEnv) {
    cachedLocalSessionToken = fromEnv;
    return fromEnv;
  }

  const dir = sessionStorageDir();
  if (!dir) {
    cachedLocalSessionToken = null;
    return null;
  }

  const candidates = listSessionTokenCandidates(dir);
  cachedLocalSessionToken = candidates[0]?.token ?? null;
  return cachedLocalSessionToken;
}

export function parseDolphinLocalApiErrorCode(body: string): string {
  try {
    const json = JSON.parse(body) as { error?: string };
    return typeof json.error === "string" ? json.error : "";
  } catch {
    return "";
  }
}

export function isDolphinLocalApiFeatureDisabledResponse(
  status: number,
  body: string,
): boolean {
  return status === 403 && parseDolphinLocalApiErrorCode(body) === "feature_disabled";
}

let localApiListFeatureDisabled = false;
let localApiListFeatureDisabledLogged = false;

/** Local API list endpoint returned feature_disabled — skip list retries this process. */
export function isDolphinLocalApiListDisabled(): boolean {
  return localApiListFeatureDisabled;
}

export function markDolphinLocalApiListDisabled(): void {
  localApiListFeatureDisabled = true;
}

export function logDolphinLocalApiListDisabledOnce(): void {
  if (localApiListFeatureDisabledLogged) return;
  localApiListFeatureDisabledLogged = true;
  console.warn(
    "[dolphin] Local API list disabled in Anty — using cloud API for profile list. Enable Local API in Dolphin Anty → Settings (port 3001) for faster listing.",
  );
}

export function describeDolphinLocalApiFailure(
  status: number,
  body: string,
): string {
  const parsedError = parseDolphinLocalApiErrorCode(body);

  if (status === 403 && parsedError === "feature_disabled") {
    return (
      "Dolphin Local API is disabled in Anty (feature_disabled). Open Dolphin Anty → Settings → enable **Local API** (port 3001), restart Anty, then retry."
    );
  }
  if (status === 401 && parsedError === "invalid session token") {
    return (
      "Dolphin Local API session expired (invalid session token). Quit and reopen Dolphin Anty (same account as DOLPHIN_API_TOKEN), ensure Local API is ON, restart `npm run dev`, then retry."
    );
  }
  if (body) return body.slice(0, 300);
  return `HTTP ${status}`;
}
