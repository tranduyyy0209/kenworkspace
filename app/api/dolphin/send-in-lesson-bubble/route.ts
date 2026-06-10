import { NextResponse } from "next/server";
import { z } from "zod";
import { assertDolphinAutomationHostAllowed } from "@/lib/dolphin/local-api-origin";
import {
  attachDolphinBrowserProfile,
  authenticateDolphinLocalApi,
  materializeDolphinBrowserProfile,
} from "@/lib/dolphin/local-api-start-profile";
import {
  PREPLY_HELLO_AUTOMATION_MAX_CHARS,
  normalizeMessageForPreplyComposer,
} from "@/lib/dolphin/preply-hello-composer-shared";
import { runPreplySendOneInLessonBubble } from "@/lib/dolphin/preply-recent-hello-automation";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

export const maxDuration = 120;
export const runtime = "nodejs";

const bodySchema = z.object({
  profileId: z.string().trim().min(1).max(64),
  wsEndpoint: z.string().min(1),
  text: z.string().min(1).max(12_000),
  preplyLocale: z.string().length(2).optional(),
  preplyHelloTypingTypoSim: z.boolean().optional(),
  preplyHelloTypingPasteSim: z.boolean().optional(),
});

type Ok = { ok: true; profileId: string; wsEndpoint?: string };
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

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, profileId: "", reason: "Invalid JSON body." } satisfies Err,
      { status: 400 },
    );
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, profileId: "", reason: "Invalid request payload." } satisfies Err,
      { status: 400 },
    );
  }

  const {
    profileId,
    wsEndpoint,
    text,
    preplyLocale,
    preplyHelloTypingTypoSim,
    preplyHelloTypingPasteSim,
  } = parsed.data;

  const raw = normalizeMessageForPreplyComposer(text);
  if (raw.length > PREPLY_HELLO_AUTOMATION_MAX_CHARS) {
    return NextResponse.json(
      {
        ok: false,
        profileId,
        reason: `Message too long for automation (${raw.length} > ${PREPLY_HELLO_AUTOMATION_MAX_CHARS}).`,
      } satisfies Err,
      { status: 400 },
    );
  }

  const lo = (preplyLocale ?? "en").replace(/[^a-z]/gi, "").slice(0, 2).toLowerCase();
  const locale = lo.length === 2 ? lo : "en";

  /** In-lesson: exact copy, human-paced — typos off for reliability. */
  const typing = {
    simulateTypoCorrections:
      preplyHelloTypingTypoSim !== undefined
        ? Boolean(preplyHelloTypingTypoSim)
        : false,
    simulatePasteLikeBurst:
      preplyHelloTypingPasteSim !== undefined
        ? Boolean(preplyHelloTypingPasteSim)
        : false,
  };

  async function sendWithWs(activeWs: string): Promise<void> {
    await runPreplySendOneInLessonBubble({
      wsEndpoint: activeWs,
      dolphinProfileId: profileId,
      text: raw,
      typing,
      preplyLocale: locale,
    });
  }

  function looksLikeCdpDisconnect(err: unknown): boolean {
    const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
    return (
      /connect|cdp|websocket|target closed|browser has been closed|econnrefused/.test(
        msg,
      )
    );
  }

  try {
    assertDolphinAutomationHostAllowed();
    let activeWs = wsEndpoint;
    let lastErr: unknown;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        await sendWithWs(activeWs);
        return NextResponse.json({
          ok: true,
          profileId,
          ...(activeWs !== wsEndpoint ? { wsEndpoint: activeWs } : {}),
        } satisfies Ok);
      } catch (err) {
        lastErr = err;
        if (attempt >= 2) break;
        if (looksLikeCdpDisconnect(err)) {
          await authenticateDolphinLocalApi();
          await materializeDolphinBrowserProfile(profileId);
          const attached = await attachDolphinBrowserProfile(profileId, {
            knownWsEndpoint: activeWs,
            profileAlreadyOpen: true,
          });
          activeWs = attached.wsEndpoint;
          continue;
        }
        await new Promise<void>((r) => setTimeout(r, 1_200));
      }
    }
    throw lastErr;
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, profileId, reason } satisfies Err, {
      status: 502,
    });
  }
}
