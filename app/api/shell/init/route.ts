import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseForUserData } from "@/lib/supabase-server";
import {
  isNavLabelKey,
  NAV_LABEL_MAX_LEN,
  type NavLabelKey,
} from "@/lib/nav-label-keys";

function sanitizeOverrides(raw: unknown): Partial<Record<NavLabelKey, string>> {
  if (!raw || typeof raw !== "object") return {};
  const out: Partial<Record<NavLabelKey, string>> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!isNavLabelKey(k) || typeof v !== "string") continue;
    const t = v.trim().replace(/\s+/g, " ").slice(0, NAV_LABEL_MAX_LEN);
    if (t.length > 0) out[k] = t;
  }
  return out;
}

/** GET /api/shell/init — auth profile + nav label overrides in one round-trip. */
export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json({ user: null, navOverrides: {} });
  }

  try {
    const db = supabaseForUserData();
    const { data, error } = await db
      .from("user_nav_label_overrides")
      .select("overrides")
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) throw error;
    const navOverrides = sanitizeOverrides(data?.overrides);
    return NextResponse.json({ user, navOverrides });
  } catch (e) {
    console.error("shell/init GET", e);
    return NextResponse.json({ user, navOverrides: {} });
  }
}
