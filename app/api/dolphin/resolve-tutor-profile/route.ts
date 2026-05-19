import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { resolveDolphinTutorProfile } from "@/lib/dolphin/resolve-dolphin-tutor-profile";
import {
  preplyTutorPublicUrlFromReferralLink,
  preplyTutorPublicUrlFromRefLinks,
} from "@/lib/dolphin/parsers";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

export const runtime = "nodejs";

const bodySchema = z.object({
  refLink: z.string().url().optional(),
  refLinks: z.array(z.string().url()).optional(),
  tutorPublicUrl: z.string().url().optional(),
  profileId: z.string().trim().min(1).max(64).optional(),
});

type Ok = {
  ok: true;
  profileId: string;
  profileName: string;
  tutorPublicUrl: string;
  matchedTag?: string;
  skippedOtherTutorProfiles?: number;
};
type Err = { ok: false; reason: string };

export async function POST(req: NextRequest) {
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

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, reason: "Invalid JSON body." } satisfies Err,
      { status: 400 },
    );
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, reason: "Invalid request." } satisfies Err,
      { status: 400 },
    );
  }

  const tutorPublicUrlFromRef =
    parsed.data.tutorPublicUrl?.trim() ||
    (parsed.data.refLink
      ? preplyTutorPublicUrlFromReferralLink(parsed.data.refLink)
      : null) ||
    (parsed.data.refLinks?.length
      ? preplyTutorPublicUrlFromRefLinks(parsed.data.refLinks)
      : null);

  const refLinks =
    parsed.data.refLinks ??
    (parsed.data.refLink ? [parsed.data.refLink] : []);

  try {
    const resolved = await resolveDolphinTutorProfile({
      preferredProfileId: parsed.data.profileId,
      preferredTutorPublicUrl: tutorPublicUrlFromRef,
      refLinks,
    });

    if (!resolved) {
      return NextResponse.json({
        ok: false,
        reason: tutorPublicUrlFromRef
          ? `No Dolphin profile tag matches ${tutorPublicUrlFromRef}. Add that URL as a tag on the tutor Anty profile.`
          : "No tutor Dolphin profile with a Preply tag (e.g. preply.com/en/tutor/7828966).",
      } satisfies Err);
    }

    return NextResponse.json({
      ok: true,
      profileId: resolved.profileId,
      profileName: resolved.profileName,
      tutorPublicUrl: resolved.tutorPublicUrl,
      matchedTag: resolved.matchedTag,
      ...(resolved.skippedOtherTutorProfiles
        ? { skippedOtherTutorProfiles: resolved.skippedOtherTutorProfiles }
        : {}),
    } satisfies Ok);
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, reason } satisfies Err, {
      status: 502,
    });
  }
}
