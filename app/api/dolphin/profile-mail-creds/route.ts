import { NextRequest, NextResponse } from "next/server";
import { listProfileMailCreds } from "@/lib/dolphin/profile-mail-creds-store";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

export const runtime = "nodejs";

type Ok = {
  ok: true;
  items: Array<{
    profileId: string;
    profileName: string | null;
    email: string;
    mailReaderLine: string;
    provider: "gmail" | "hotmail";
    gmailVerificationMode: "totp" | "recovery_email" | null;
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
    const rows = await listProfileMailCreds(user.id);
    return NextResponse.json({
      ok: true,
      items: rows.map((r) => ({
        profileId: r.profileId,
        profileName: r.profileName ?? null,
        email: r.email,
        mailReaderLine: r.mailReaderLine,
        provider: r.provider,
        gmailVerificationMode: r.gmailVerificationMode ?? null,
      })),
    } satisfies Ok);
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Failed to load accounts.";
    return NextResponse.json({ ok: false, reason } satisfies Err, { status: 500 });
  }
}
