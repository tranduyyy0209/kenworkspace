import {
  DOLPHIN_API_BASE,
  DOLPHIN_API_TOKEN_ENV,
} from "@/lib/dolphin/constants";
import type { ParsedProxy } from "@/lib/dolphin/types";

export function parsedProxyToDolphinPayload(proxy: ParsedProxy) {
  return {
    name: `${proxy.type}://${proxy.host}:${proxy.port}`,
    type: proxy.type,
    host: proxy.host,
    port: String(proxy.port),
    login: proxy.user,
    password: proxy.pass,
  };
}

/** Update proxy on a Dolphin cloud profile (used before restart for Preply fallback). */
export async function patchDolphinBrowserProfileProxy(
  profileId: string,
  proxy: ParsedProxy,
): Promise<void> {
  const token = process.env[DOLPHIN_API_TOKEN_ENV]?.trim();
  if (!token) {
    throw new Error(
      `${DOLPHIN_API_TOKEN_ENV} is not set — cannot update profile proxy.`,
    );
  }
  const id = encodeURIComponent(profileId.trim());
  const url = `${DOLPHIN_API_BASE}/browser_profiles/${id}`;
  const res = await fetch(url, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ proxy: parsedProxyToDolphinPayload(proxy) }),
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `Dolphin PATCH profile proxy failed (HTTP ${res.status}).${body ? ` ${body.slice(0, 400)}` : ""}`,
    );
  }
}
