import { getAuthHeaders } from "@/lib/auth-context";
import { getOrCreateIeltsGuestUsername } from "@/lib/ielts-guest-identity";
import { IELTS_GUEST_HEADER } from "@/lib/resolve-ielts-guest-user";

export function getIeltsGuestOrAuthHeaders(): Record<string, string> {
  const auth = getAuthHeaders();
  if (auth.Authorization) return auth;
  return { [IELTS_GUEST_HEADER]: getOrCreateIeltsGuestUsername() };
}

/** fetch with Bearer token or IELTS guest username header (no login). */
export async function ieltsGuestFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  return fetch(input, {
    ...init,
    headers: {
      ...getIeltsGuestOrAuthHeaders(),
      ...(init?.headers as Record<string, string>),
    },
  });
}
