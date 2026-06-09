import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { DOLPHIN_API_TOKEN_ENV } from "@/lib/dolphin/constants";
import {
  patchDolphinBrowserProfileNotes,
} from "@/lib/dolphin/dolphin-cloud-profile-notes";
import {
  normalizeProfileNotesContent,
  parseProfileLoginCreds,
} from "@/lib/dolphin/parse-profile-login-creds";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

export const runtime = "nodejs";

const bodySchema = z.object({
  profileId: z.string().trim().min(1).max(64),
  content: z.string().trim().min(1).max(8_000),
});

type Ok = { ok: true; profileId: string; content: string };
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

  if (!process.env[DOLPHIN_API_TOKEN_ENV]?.trim()) {
    return NextResponse.json(
      {
        ok: false,
        reason: `${DOLPHIN_API_TOKEN_ENV} is not set.`,
      } satisfies Err,
      { status: 500 },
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
      { ok: false, reason: "Invalid request body." } satisfies Err,
      { status: 400 },
    );
  }

  const { profileId, content } = parsed.data;
  if (!parseProfileLoginCreds(content)) {
    return NextResponse.json(
      {
        ok: false,
        reason:
          "Could not parse line. Use email|password or email|password|third (TOTP secret or recovery email).",
      } satisfies Err,
      { status: 400 },
    );
  }

  const pipeLine =
    normalizeProfileNotesContent(content)?.pipeLine ?? content.trim();

  try {
    await patchDolphinBrowserProfileNotes(profileId, {
      content: pipeLine,
      color: "blue",
      style: "text",
    });
    return NextResponse.json({
      ok: true,
      profileId,
      content: pipeLine,
    } satisfies Ok);
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Failed to save Notes.";
    return NextResponse.json({ ok: false, reason } satisfies Err, { status: 502 });
  }
}
