import { NextResponse } from "next/server";
import { z } from "zod";
import { openPreplyLoginTabForProfile } from "@/lib/dolphin/preply-login-automation";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

export const runtime = "nodejs";
export const maxDuration = 120;

const bodySchema = z.object({
  profileId: z.string().trim().min(1).max(64),
  knownWsEndpoint: z.string().min(1).optional(),
  preplyLocale: z.string().length(2).optional(),
});

type Ok = {
  ok: true;
  profileId: string;
  wsEndpoint: string;
  alreadyLoggedIn?: boolean;
};
type Err = { ok: false; profileId: string; reason: string };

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

  const body: unknown = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, profileId: "", reason: "Invalid payload." } satisfies Err,
      { status: 400 },
    );
  }

  const { profileId, knownWsEndpoint, preplyLocale } = parsed.data;

  try {
    const result = await openPreplyLoginTabForProfile(profileId, {
      knownWsEndpoint,
      preplyLocale,
    });
    return NextResponse.json({
      ok: true,
      profileId,
      wsEndpoint: result.wsEndpoint,
      alreadyLoggedIn: result.alreadyLoggedIn,
    } satisfies Ok);
  } catch (e) {
    return NextResponse.json(
      {
        ok: false,
        profileId,
        reason: e instanceof Error ? e.message : "Unknown error",
      } satisfies Err,
      { status: 500 },
    );
  }
}
