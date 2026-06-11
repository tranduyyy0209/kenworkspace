import {
  DOLPHIN_API_BASE,
  DOLPHIN_API_TOKEN_ENV,
} from "@/lib/dolphin/constants";
import { patchDolphinBrowserProfileFields } from "@/lib/dolphin/dolphin-cloud-profile-patch";

const DOLPHIN_API_CF_BASE = "https://api.dolphin-anty-api-cf.com";
const DOLPHIN_CLOUD_API_BASES = [DOLPHIN_API_BASE, DOLPHIN_API_CF_BASE] as const;

export type DolphinProfileNotesMeta = {
  content: string;
  color: string;
  style: string;
};

function getDolphinApiToken(): string {
  const token = process.env[DOLPHIN_API_TOKEN_ENV]?.trim();
  if (!token) {
    throw new Error(
      `${DOLPHIN_API_TOKEN_ENV} is not set — cannot access Dolphin profiles.`,
    );
  }
  return token;
}

export function extractDolphinProfileNotes(
  json: unknown,
): DolphinProfileNotesMeta | null {
  if (!json || typeof json !== "object") return null;
  const obj = json as Record<string, unknown>;
  const notesObj =
    obj["notes"] && typeof obj["notes"] === "object"
      ? (obj["notes"] as Record<string, unknown>)
      : null;
  const dataObj =
    obj["data"] && typeof obj["data"] === "object"
      ? (obj["data"] as Record<string, unknown>)
      : null;
  const dataNotesObj =
    dataObj && dataObj["notes"] && typeof dataObj["notes"] === "object"
      ? (dataObj["notes"] as Record<string, unknown>)
      : null;

  const contentRaw =
    (notesObj ? notesObj["content"] : undefined) ??
    (typeof obj["notes"] === "string" ? obj["notes"] : undefined) ??
    (dataNotesObj ? dataNotesObj["content"] : undefined) ??
    (typeof dataObj?.["notes"] === "string" ? dataObj["notes"] : undefined);

  if (typeof contentRaw !== "string" || !contentRaw.trim()) return null;

  const color =
    (notesObj && typeof notesObj["color"] === "string"
      ? notesObj["color"]
      : undefined) ??
    (dataNotesObj && typeof dataNotesObj["color"] === "string"
      ? dataNotesObj["color"]
      : undefined) ??
    "blue";
  const style =
    (notesObj && typeof notesObj["style"] === "string"
      ? notesObj["style"]
      : undefined) ??
    (dataNotesObj && typeof dataNotesObj["style"] === "string"
      ? dataNotesObj["style"]
      : undefined) ??
    "text";

  return { content: contentRaw, color, style };
}

async function fetchDolphinBrowserProfileFromCloud(
  profileId: string,
): Promise<{ ok: true; json: unknown } | { ok: false; status: number; body: string }> {
  const token = getDolphinApiToken();
  const id = encodeURIComponent(profileId.trim());
  const path = `/browser_profiles/${id}`;
  let lastStatus = 0;
  let lastBody = "";

  for (const base of DOLPHIN_CLOUD_API_BASES) {
    const res = await fetch(`${base}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    }).catch(() => null);
    if (!res) continue;
    if (res.ok) {
      return { ok: true, json: await res.json().catch(() => null) };
    }
    lastStatus = res.status;
    lastBody = await res.text().catch(() => "");
    if (res.status < 500) {
      return { ok: false, status: res.status, body: lastBody };
    }
  }

  return { ok: false, status: lastStatus || 502, body: lastBody };
}

/**
 * Load one profile (for Notes / creds) via Dolphin Cloud API.
 */
export async function fetchDolphinBrowserProfile(
  profileId: string,
): Promise<unknown> {
  const cloud = await fetchDolphinBrowserProfileFromCloud(profileId);
  if (cloud.ok) return cloud.json;

  const cloud500 = cloud.status >= 500;
  const hint = cloud500
    ? " Cloud returned 500 for this profile — Notes may be corrupted; fix in Anty (plain pipe line) or delete/recreate the profile."
    : "";
  throw new Error(
    `Could not load Dolphin profile ${profileId}. Cloud API: HTTP ${cloud.status}${cloud.body ? ` — ${cloud.body.slice(0, 200)}` : ""}.${hint} Check ${DOLPHIN_API_TOKEN_ENV} matches your Dolphin Anty account.`,
  );
}

/** Update Notes on a Dolphin profile (Local API first, then Cloud fallback). */
export async function patchDolphinBrowserProfileNotes(
  profileId: string,
  notes: DolphinProfileNotesMeta,
): Promise<void> {
  const content = notes.content.trim();
  await patchDolphinBrowserProfileFields(
    profileId,
    {
      notes: {
        content,
        color: notes.color || "blue",
        style: notes.style || "text",
      },
    },
    { preferLocal: true },
  );
}
