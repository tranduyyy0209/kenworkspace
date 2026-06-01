import { NextResponse, type NextRequest } from "next/server";
import { listDolphinProfilesWithPreplyTutorTag } from "@/lib/dolphin/resolve-dolphin-tutor-profile";
import { subjectFromDolphinTags } from "@/lib/dolphin/dolphin-cloud-list-profiles";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

export const runtime = "nodejs";

type Ok = {
  ok: true;
  tutors: Array<{
    profileId: string;
    profileName: string;
    tutorPublicUrl: string;
    subject?: string;
  }>;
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
    const rows = await listDolphinProfilesWithPreplyTutorTag();
    return NextResponse.json({
      ok: true,
      tutors: rows.map((r) => ({
        profileId: r.row.id,
        profileName: r.row.name,
        tutorPublicUrl: r.tutorPublicUrl,
        subject: subjectFromDolphinTags(r.row.tags) ?? undefined,
      })),
    } satisfies Ok);
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, reason } satisfies Err, {
      status: 502,
    });
  }
}
