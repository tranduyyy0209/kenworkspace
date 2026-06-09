import {
  DOLPHIN_API_BASE,
  DOLPHIN_API_TOKEN_ENV,
} from "@/lib/dolphin/constants";
import { fetchDolphinLocalApiWithSession } from "@/lib/dolphin/local-api-start-profile";
import { dolphinLocalApiV1Base } from "@/lib/dolphin/local-api-origin";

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
  const res = await fetch(`${DOLPHIN_API_BASE}/browser_profiles/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    return { ok: false, status: res.status, body };
  }
  return { ok: true, json: await res.json().catch(() => null) };
}

async function fetchDolphinBrowserProfileFromLocal(
  profileId: string,
): Promise<unknown> {
  const id = encodeURIComponent(profileId.trim());
  const url = `${dolphinLocalApiV1Base()}/browser_profiles/${id}`;
  const res = await fetchDolphinLocalApiWithSession(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `Dolphin Local API profile fetch failed (HTTP ${res.status}).${body ? ` ${body.slice(0, 400)}` : ""}`,
    );
  }
  return res.json().catch(() => null);
}

/** Cloud first; on 5xx fall back to Dolphin Anty Local API (desktop app open). */
export async function fetchDolphinBrowserProfile(
  profileId: string,
): Promise<unknown> {
  const cloud = await fetchDolphinBrowserProfileFromCloud(profileId);
  if (cloud.ok) return cloud.json;

  if (cloud.status >= 500) {
    try {
      return await fetchDolphinBrowserProfileFromLocal(profileId);
    } catch (localErr) {
      const localMsg =
        localErr instanceof Error ? localErr.message : String(localErr);
      throw new Error(
        `Dolphin Cloud profile fetch failed (HTTP ${cloud.status}). Local API fallback also failed: ${localMsg}`,
      );
    }
  }

  throw new Error(
    `Dolphin profile fetch failed (HTTP ${cloud.status}).${cloud.body ? ` ${cloud.body.slice(0, 400)}` : ""}`,
  );
}

/** Update Notes on a Dolphin cloud profile. */
export async function patchDolphinBrowserProfileNotes(
  profileId: string,
  notes: DolphinProfileNotesMeta,
): Promise<void> {
  const token = getDolphinApiToken();
  const id = encodeURIComponent(profileId.trim());
  const res = await fetch(`${DOLPHIN_API_BASE}/browser_profiles/${id}`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ notes }),
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `Dolphin PATCH profile notes failed (HTTP ${res.status}).${body ? ` ${body.slice(0, 400)}` : ""}`,
    );
  }
}
