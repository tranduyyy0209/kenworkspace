import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

export const runtime = "nodejs";

type Err = { ok: false; profileId: string; reason: string };

/** Disabled — tutor hearts/favorites were removed (ban risk). */
export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json(
      { ok: false, profileId: "", reason: "Sign in required." } satisfies Err,
      { status: 401 },
    );
  }
  if (!userHasPreplyFeatureAccess(user.username)) {
    return NextResponse.json(
      {
        ok: false,
        profileId: "",
        reason: "This tool is not available for your account.",
      } satisfies Err,
      { status: 403 },
    );
  }

  let profileId = "";
  try {
    const body = (await req.json()) as { profileId?: string };
    profileId = typeof body.profileId === "string" ? body.profileId : "";
  } catch {
    /* ignore */
  }

  return NextResponse.json(
    {
      ok: false,
      profileId,
      reason: "Tutor heart/save is disabled in this app (ban risk).",
    } satisfies Err,
    { status: 410 },
  );
}
