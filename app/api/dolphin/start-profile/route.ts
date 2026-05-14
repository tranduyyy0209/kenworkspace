import { NextResponse } from "next/server";
import { z } from "zod";
import { assertDolphinAutomationHostAllowed } from "@/lib/dolphin/local-api-origin";
import { runPreplyRecentThreadHello } from "@/lib/dolphin/preply-recent-hello-automation";
import {
  authenticateDolphinLocalApi,
  materializeDolphinBrowserProfile,
  startDolphinBrowserProfile,
} from "@/lib/dolphin/local-api-start-profile";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

/**
 * Pre-trial Preply hello: the Open profile UI starts tutor automation first, then
 * student (sequential `postStart`), never both at the same wall-clock beat.
 */
export const maxDuration = 300;
export const runtime = "nodejs";

const bodySchema = z.object({
  profileId: z.string().trim().min(1).max(64),
  /** When true: Preply Messages → recent thread (with jitter) → type message → Enter. */
  openRecentPreplyHello: z.boolean().optional().default(false),
  /** Override default "Hello" (pre-trial pool messages can be long). */
  preplyHelloMessage: z.string().trim().min(1).max(12_000).optional(),
  /** Low-risk adjacent-key mistype + immediate backspace during typing. */
  preplyHelloTypingTypoSim: z.boolean().optional(),
  /** Fast burst mid-string to mimic paste + occasional micro-fix (no OS clipboard). */
  preplyHelloTypingPasteSim: z.boolean().optional(),
});

type Ok = {
  ok: true;
  profileId: string;
  wsEndpoint: string;
  preplyHelloSent?: boolean;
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
      { ok: false, profileId: "", reason: "Invalid profile id." } satisfies Err,
      { status: 400 },
    );
  }
  const {
    profileId,
    openRecentPreplyHello,
    preplyHelloMessage,
    preplyHelloTypingTypoSim,
    preplyHelloTypingPasteSim,
  } = parsed.data;

  const typoResolved =
    preplyHelloTypingTypoSim !== undefined
      ? Boolean(preplyHelloTypingTypoSim)
      : Math.random() < 0.9;
  const pasteResolved =
    preplyHelloTypingPasteSim !== undefined
      ? Boolean(preplyHelloTypingPasteSim)
      : Math.random() < 0.86;

  try {
    assertDolphinAutomationHostAllowed();
    await authenticateDolphinLocalApi();
    await materializeDolphinBrowserProfile(profileId);
    const { wsEndpoint } = await startDolphinBrowserProfile(profileId);

    let preplyHelloSent = false;
    if (openRecentPreplyHello) {
      await runPreplyRecentThreadHello({
        wsEndpoint,
        message: preplyHelloMessage ?? "Hello",
        typing: {
          simulateTypoCorrections: typoResolved,
          simulatePasteLikeBurst: pasteResolved,
        },
      });
      preplyHelloSent = true;
    }

    return NextResponse.json({
      ok: true,
      profileId,
      wsEndpoint,
      ...(preplyHelloSent ? { preplyHelloSent: true } : {}),
    } satisfies Ok);
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({
      ok: false,
      profileId,
      reason,
    } satisfies Err);
  }
}
