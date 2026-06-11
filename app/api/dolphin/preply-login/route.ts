import { NextResponse } from "next/server";
import { z } from "zod";
import {
  isPreplyProbablyLoggedIn,
  preplyLoginEmailFieldVisible,
} from "@/lib/dolphin/preply-homepage-warm";
import {
  fillAndSubmitPreplyLogin,
  openPreplyLoginTabForProfile,
  submitPreplyLoginOnOpenTab,
} from "@/lib/dolphin/preply-login-automation";
import type { Page } from "playwright-core";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

export const runtime = "nodejs";
export const maxDuration = 180;

const bodySchema = z.object({
  profileId: z.string().trim().min(1).max(64),
  email: z.string().trim().min(1),
  password: z.string().min(1),
  knownWsEndpoint: z.string().min(1).optional(),
  preplyLocale: z.string().length(2).optional(),
  /** Skip opening /login — tab was already opened via /preply-login/open-tab. */
  loginTabOpen: z.boolean().optional().default(false),
});

type Ok = { ok: true; profileId: string; wsEndpoint: string };
type Err = { ok: false; profileId: string; reason: string; preplyUrl?: string };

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
      { ok: false, profileId: "", reason: "This tool is not available for your account." } satisfies Err,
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

  const {
    profileId,
    email,
    password,
    knownWsEndpoint,
    preplyLocale,
    loginTabOpen,
  } = parsed.data;

  try {
    let wsEndpoint = knownWsEndpoint ?? "";
    let page: Page;

    if (loginTabOpen && knownWsEndpoint) {
      const result = await submitPreplyLoginOnOpenTab(
        profileId,
        { email, password },
        { knownWsEndpoint, preplyLocale },
      );
      wsEndpoint = result.wsEndpoint;
      page = result.page;
    } else {
      const opened = await openPreplyLoginTabForProfile(profileId, {
        knownWsEndpoint,
        preplyLocale,
      });
      wsEndpoint = opened.wsEndpoint;
      page = opened.page;

      if (opened.alreadyLoggedIn) {
        return NextResponse.json({ ok: true, profileId, wsEndpoint } satisfies Ok);
      }

      await fillAndSubmitPreplyLogin(
        page,
        { email, password },
        preplyLocale,
        { loginTabOpen: false },
      );
    }

    const loggedInAfter =
      (await isPreplyProbablyLoggedIn(page, { markerTimeoutMs: 400 })) &&
      !(await preplyLoginEmailFieldVisible(page, 500));
    if (!loggedInAfter) {
      return NextResponse.json(
        {
          ok: false,
          profileId,
          reason:
            "Preply login did not complete (possible CAPTCHA / Verify it’s you). Finish login manually in Dolphin, then retry.",
          preplyUrl: page.url(),
        } satisfies Err,
        { status: 409 },
      );
    }

    return NextResponse.json({ ok: true, profileId, wsEndpoint } satisfies Ok);
  } catch (e) {
    return NextResponse.json(
      { ok: false, profileId, reason: e instanceof Error ? e.message : "Unknown error" } satisfies Err,
      { status: 500 },
    );
  }
}
