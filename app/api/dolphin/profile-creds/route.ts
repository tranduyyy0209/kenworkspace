import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { DOLPHIN_API_TOKEN_ENV } from "@/lib/dolphin/constants";
import {
  extractDolphinProfileNotes,
  fetchDolphinBrowserProfile,
} from "@/lib/dolphin/dolphin-cloud-profile-notes";
import {
  inferGmailVerification,
  inferNotesMailProvider,
  parseProfileLoginCreds,
  type GmailVerificationMode,
} from "@/lib/dolphin/parse-profile-login-creds";
import {
  getProfileMailCreds,
  storedProfileMailCredsToLoginPayload,
} from "@/lib/dolphin/profile-mail-creds-store";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

type CredsPayload = {
  email: string;
  password: string;
  totp: string;
  preplyDisplayName?: string;
  mailProvider: "gmail" | "hotmail";
  mailReaderLine?: string;
  gmailVerificationMode?: GmailVerificationMode | null;
  recoveryEmail?: string;
};

type Ok =
  | { ok: true; profileId: string; creds: CredsPayload; source?: "supabase" | "dolphin" }
  | { ok: true; profileId: string; creds: null; reason: string };
type Err = { ok: false; reason: string };

const querySchema = z.object({
  profileId: z.string().trim().min(1).max(64),
});

export const runtime = "nodejs";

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

  const parsed = querySchema.safeParse({
    profileId: req.nextUrl.searchParams.get("profileId") ?? "",
  });
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, reason: "Invalid profile id." } satisfies Err,
      { status: 400 },
    );
  }

  const profileId = parsed.data.profileId;

  try {
    const stored = await getProfileMailCreds(user.id, profileId);
    if (stored) {
      return NextResponse.json({
        ok: true,
        profileId,
        creds: storedProfileMailCredsToLoginPayload(stored),
        source: "supabase",
      } satisfies Ok);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!/dolphin_profile_mail_creds/i.test(msg)) {
      console.warn("[profile-creds] Supabase load failed:", msg);
    }
  }

  const token = process.env[DOLPHIN_API_TOKEN_ENV]?.trim();
  if (!token) {
    return NextResponse.json(
      { ok: false, reason: `${DOLPHIN_API_TOKEN_ENV} is not set.` } satisfies Err,
      { status: 500 },
    );
  }

  let json: unknown;
  try {
    json = await fetchDolphinBrowserProfile(profileId);
  } catch (err) {
    const reason =
      err instanceof Error ? err.message : "Dolphin profile fetch failed.";
    return NextResponse.json({
      ok: true,
      profileId,
      creds: null,
      reason: `${reason} Run Mail login first to save creds, or enter email/password manually.`,
    } satisfies Ok);
  }

  const notesText = extractDolphinProfileNotes(json)?.content ?? "";
  const creds = parseProfileLoginCreds(notesText);
  if (!creds) {
    return NextResponse.json({
      ok: true,
      profileId,
      creds: null,
      reason:
        "No saved creds for this profile. Complete Mail login first, or paste email|password in Dolphin Notes.",
    } satisfies Ok);
  }
  const mail = inferNotesMailProvider(notesText);
  const gmailVerify = inferGmailVerification(creds.totp);
  return NextResponse.json({
    ok: true,
    profileId,
    creds: {
      ...creds,
      mailProvider: mail.mailProvider,
      ...(mail.mailReaderLine ? { mailReaderLine: mail.mailReaderLine } : {}),
      gmailVerificationMode: gmailVerify.mode,
      ...(gmailVerify.recoveryEmail
        ? { recoveryEmail: gmailVerify.recoveryEmail }
        : {}),
    },
    source: "dolphin",
  } satisfies Ok);
}
