import { patchDolphinBrowserProfileFields } from "@/lib/dolphin/dolphin-cloud-profile-patch";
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
  await patchDolphinBrowserProfileFields(profileId, {
    proxy: parsedProxyToDolphinPayload(proxy),
  });
}
