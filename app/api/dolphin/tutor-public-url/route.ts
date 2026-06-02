import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { DOLPHIN_API_BASE, DOLPHIN_API_TOKEN_ENV } from "@/lib/dolphin/constants";
import { preplyTutorPublicUrlFromDolphinTag } from "@/lib/dolphin/dolphin-cloud-list-profiles";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

export const runtime = "nodejs";

type Ok = { ok: true; profileId: string; tutorPublicUrl: string };
type Err = { ok: false; reason: string };

const querySchema = z.object({
  profileId: z.string().trim().min(1).max(64),
});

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
  const obj = json && typeof json === "object" ? (json as Record<string, unknown>) : null;
  const data =
    obj && obj["data"] && typeof obj["data"] === "object"
      ? (obj["data"] as Record<string, unknown>)
      : null;
  const browserProfile =
    obj && obj["browserProfile"] && typeof obj["browserProfile"] === "object"
      ? (obj["browserProfile"] as Record<string, unknown>)
      : null;

  const tags: unknown =
    (obj ? obj["tags"] : undefined) ??
    (data ? data["tags"] : undefined) ??
    (browserProfile ? browserProfile["tags"] : undefined) ??
    [];
  const arr: string[] = Array.isArray(tags)
    ? tags.map((t) => String(t ?? "").trim()).filter(Boolean)
    : typeof tags === "string"
      ? tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
      : [];

  for (const tag of arr) {
    const url = preplyTutorPublicUrlFromDolphinTag(tag);
    if (url) {
      return NextResponse.json({
        ok: true,
        profileId,
        tutorPublicUrl: url,
      } satisfies Ok);
    }
  }

  return NextResponse.json(
    {
      ok: false,
      reason:
        "No Preply tutor URL tag found on this tutor profile. Add tag like https://preply.com/en/tutor/7828966",
    } satisfies Err,
    { status: 404 },
  );
}

