import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { DOLPHIN_API_BASE, DOLPHIN_API_TOKEN_ENV } from "@/lib/dolphin/constants";
import { parseProfileLoginCreds, inferNotesMailProvider } from "@/lib/dolphin/parse-profile-login-creds";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

type Ok =
  | {
      ok: true;
      profileId: string;
      creds: {
        email: string;
        password: string;
        totp: string;
        preplyDisplayName?: string;
        mailProvider: "gmail" | "hotmail";
        mailReaderLine?: string;
      };
    }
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

  const token = process.env[DOLPHIN_API_TOKEN_ENV]?.trim();
  if (!token) {
    return NextResponse.json(
      { ok: false, reason: `${DOLPHIN_API_TOKEN_ENV} is not set.` } satisfies Err,
      { status: 500 },
    );
  }

  const profileId = parsed.data.profileId;
  const id = encodeURIComponent(profileId);
  const res = await fetch(`${DOLPHIN_API_BASE}/browser_profiles/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    return NextResponse.json(
      {
        ok: false,
        reason: `Dolphin profile fetch failed (HTTP ${res.status}).${body ? ` ${body.slice(0, 200)}` : ""}`,
      } satisfies Err,
      { status: 502 },
    );
  }

  const json: unknown = await res.json().catch(() => null);
  const notes = (() => {
    if (!json || typeof json !== "object") return "";
    const obj = json as Record<string, unknown>;
    const notesObj =
      obj["notes"] && typeof obj["notes"] === "object"
        ? (obj["notes"] as Record<string, unknown>)
        : null;
    const dataObj =
      obj["data"] && typeof obj["data"] === "object"
        ? (obj["data"] as Record<string, unknown>)
        : null;
    const dataNotesObj =
      dataObj && dataObj["notes"] && typeof dataObj["notes"] === "object"
        ? (dataObj["notes"] as Record<string, unknown>)
        : null;

    return (
      (notesObj ? notesObj["content"] : undefined) ??
      obj["notes"] ??
      (dataNotesObj ? dataNotesObj["content"] : undefined) ??
      (dataObj ? dataObj["notes"] : undefined) ??
      ""
    );
  })();

  const notesText = typeof notes === "string" ? notes : "";
  const creds = parseProfileLoginCreds(notesText);
  if (!creds) {
    return NextResponse.json({
      ok: true,
      profileId,
      creds: null,
      reason:
        "No creds in Dolphin profile Notes. Format: email|password|recovery|totp|displayName",
    } satisfies Ok);
  }
  const mail = inferNotesMailProvider(notesText);
  return NextResponse.json({
    ok: true,
    profileId,
    creds: {
      ...creds,
      mailProvider: mail.mailProvider,
      ...(mail.mailReaderLine ? { mailReaderLine: mail.mailReaderLine } : {}),
    },
  } satisfies Ok);
}

