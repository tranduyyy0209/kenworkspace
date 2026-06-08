import { NextRequest, NextResponse } from "next/server";
import { listAllDolphinBrowserProfiles } from "@/lib/dolphin/list-all-dolphin-browser-profiles";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

export const runtime = "nodejs";
export const maxDuration = 60;

type Ok = {
  ok: true;
  profiles: Array<{ profileId: string; profileName: string }>;
};
type Err = { ok: false; reason: string };

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json(
      { ok: false, reason: "Sign in required." } satisfies Err,
      { status: 401 },
    );
  }
  if (!userHasPreplyFeatureAccess(user.username)) {
    return NextResponse.json(
      { ok: false, reason: "This tool is not available for your account." } satisfies Err,
      { status: 403 },
    );
  }

  try {
    const rows = await listAllDolphinBrowserProfiles();
    return NextResponse.json({
      ok: true,
      profiles: rows.map((r) => ({
        profileId: r.id,
        profileName: r.name,
      })),
    } satisfies Ok);
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, reason } satisfies Err, {
      status: 502,
    });
  }
}
