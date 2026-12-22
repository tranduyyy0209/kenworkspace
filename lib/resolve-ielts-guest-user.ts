import { getAuthUser } from "@/lib/get-auth-user";
import { resolvePublicAuthor } from "@/lib/ensure-ielts-public-user";
import { supabaseForUserData } from "@/lib/supabase-server";

import { IELTS_GUEST_HEADER } from "@/lib/ielts-guest-header";

export { IELTS_GUEST_HEADER };

/** Logged-in user, or auto-provisioned guest_* from IELTS header. */
export async function resolveIeltsGuestOrAuthUser(
  req: Request,
): Promise<{ id: string; username: string } | null> {
  const authUser = await getAuthUser(req);
  if (authUser) return authUser;

  const guestUsername =
    req.headers.get(IELTS_GUEST_HEADER)?.trim() ??
    req.headers.get("X-Ielts-Guest-Username")?.trim();
  if (!guestUsername) return null;

  const db = supabaseForUserData();
  return resolvePublicAuthor(db, guestUsername);
}
