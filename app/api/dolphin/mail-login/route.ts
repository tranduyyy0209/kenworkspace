import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { assertDolphinAutomationHostAllowed } from "@/lib/dolphin/local-api-origin";
import {
  attachDolphinBrowserProfile,
  authenticateDolphinLocalApi,
  materializeDolphinBrowserProfile,
} from "@/lib/dolphin/local-api-start-profile";
import { patchDolphinBrowserProfileNotes } from "@/lib/dolphin/dolphin-cloud-profile-notes";
import {
  runMailOnlyLogin,
  type MailOnlyLoginAction,
} from "@/lib/dolphin/mail-only-login";
import { normalizeProfileNotesContent } from "@/lib/dolphin/parse-profile-login-creds";
import { removeNotesMailPoolLine } from "@/lib/dolphin/notes-mail-pool-db";
import { upsertProfileMailCreds } from "@/lib/dolphin/profile-mail-creds-store";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

/** Gmail 2FA + smail1s paste can take a while. */
export const maxDuration = 300;
export const runtime = "nodejs";

const bodySchema = z.object({
  profileId: z.string().trim().min(1).max(64),
  profileName: z.string().trim().max(120).optional(),
  email: z.string().trim().min(1),
  password: z.string().min(1),
  totp: z.string().trim().optional().default(""),
  recoveryEmail: z.string().trim().optional().default(""),
  gmailVerificationMode: z.enum(["totp", "recovery_email"]).optional(),
  mailProvider: z.enum(["gmail", "hotmail"]).optional().default("gmail"),
  mailReaderLine: z.string().trim().min(1).optional(),
  action: z.enum(["gmail", "smail1s"]).optional().default("gmail"),
  knownWsEndpoint: z.string().min(1).optional(),
  /** Exact account line from the paste field — used to consume from mail pool. */
  poolConsumeLine: z.string().trim().min(1).optional(),
});

type Ok = {
  ok: true;
  profileId: string;
  email: string;
  action: MailOnlyLoginAction;
  wsEndpoint: string;
  poolCount?: number;
  reusedRunningProfile?: boolean;
  recoveredZombieProfile?: boolean;
};
type Err = { ok: false; profileId: string; reason: string };

export async function POST(req: NextRequest) {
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
      { ok: false, profileId: "", reason: "Invalid request body." } satisfies Err,
      { status: 400 },
    );
  }

  const {
    profileId,
    profileName,
    email,
    password,
    totp,
    recoveryEmail,
    gmailVerificationMode,
    mailProvider,
    mailReaderLine,
    action,
    knownWsEndpoint,
    poolConsumeLine,
  } = parsed.data;

  const resolvedAction: MailOnlyLoginAction =
    action === "smail1s"
      ? "smail1s"
      : mailProvider === "hotmail"
        ? "smail1s"
        : "gmail";

  try {
    assertDolphinAutomationHostAllowed();
    await authenticateDolphinLocalApi();
    await materializeDolphinBrowserProfile(profileId);

    const notesLine = mailReaderLine?.trim();
    if (notesLine) {
      const normalized = normalizeProfileNotesContent(notesLine);
      if (normalized) {
        try {
          await patchDolphinBrowserProfileNotes(profileId, {
            content: normalized.pipeLine,
            color: "blue",
            style: "text",
          });
        } catch {
          // Notes sync is best-effort; mail login can continue.
        }
      }
    }

    const attached = await attachDolphinBrowserProfile(profileId, {
      knownWsEndpoint,
    });

    await runMailOnlyLogin(attached.wsEndpoint, {
      mailProvider,
      email,
      password,
      totp,
      recoveryEmail,
      gmailVerificationMode,
      mailReaderLine,
      action: resolvedAction,
    });

    const savedLine =
      mailReaderLine?.trim() ||
      normalizeProfileNotesContent(
        [email, password, totp || recoveryEmail].filter(Boolean).join("|"),
      )?.pipeLine ||
      `${email}|${password}`;
    try {
      await upsertProfileMailCreds(user.id, {
        profileId,
        profileName,
        provider: mailProvider,
        email,
        password,
        mailReaderLine: savedLine,
        gmailVerificationMode,
        totpSecret: totp,
        recoveryEmail,
      });
    } catch (saveErr) {
      console.warn(
        "[mail-login] Supabase profile creds save failed:",
        saveErr instanceof Error ? saveErr.message : saveErr,
      );
    }

    let poolCount: number | undefined;
    try {
      const poolLine =
        poolConsumeLine?.trim() || mailReaderLine?.trim() || savedLine;
      poolCount = await removeNotesMailPoolLine(mailProvider, poolLine);
    } catch (poolErr) {
      console.warn(
        "[mail-login] mail pool consume failed:",
        poolErr instanceof Error ? poolErr.message : poolErr,
      );
    }

    return NextResponse.json({
      ok: true,
      profileId,
      email,
      action: resolvedAction,
      wsEndpoint: attached.wsEndpoint,
      ...(poolCount !== undefined ? { poolCount } : {}),
      ...(attached.reusedRunningProfile
        ? { reusedRunningProfile: true }
        : {}),
      ...(attached.recoveredZombieProfile
        ? { recoveredZombieProfile: true }
        : {}),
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
