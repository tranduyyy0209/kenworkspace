import { dedupeClientFetch } from "@/lib/client-api-dedupe";
import { getAuthHeaders } from "@/lib/auth-context";
import type { AuthUser } from "@/lib/auth-context";
import type { NavLabelKey } from "@/lib/nav-label-keys";

export type ShellInitPayload = {
  user: AuthUser | null;
  navOverrides: Partial<Record<NavLabelKey, string>>;
};

let shellInitPromise: Promise<ShellInitPayload> | null = null;

/** Single bootstrap call for auth profile + nav label overrides. */
export async function fetchShellInit(): Promise<ShellInitPayload> {
  if (!shellInitPromise) {
    shellInitPromise = dedupeClientFetch("/api/shell/init", {
      headers: { ...getAuthHeaders() },
    })
      .then(async (res) => {
        if (!res.ok) return { user: null, navOverrides: {} };
        return (await res.json()) as ShellInitPayload;
      })
      .catch(() => ({ user: null, navOverrides: {} }));
  }
  return shellInitPromise;
}

export function bustShellInit(): void {
  shellInitPromise = null;
}
