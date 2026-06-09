import { chromium } from "playwright-core";
import type { NotesMailProvider } from "@/lib/dolphin/types";
import type { GmailVerificationMode } from "@/lib/dolphin/parse-profile-login-creds";
import { loginGoogleInPage } from "@/lib/dolphin/gmail-login-playwright";
import { resolveHumanTypingPace } from "@/lib/dolphin/playwright-human-typing";
import { runSmail1sMailboxCheckInContext } from "@/lib/dolphin/smail1s-hotmail-reader";

export type MailOnlyLoginAction = "gmail" | "smail1s";

export type MailOnlyLoginInput = {
  mailProvider: NotesMailProvider;
  email: string;
  password: string;
  totp?: string;
  recoveryEmail?: string;
  gmailVerificationMode?: GmailVerificationMode;
  /** OAuth pipe line for smail1s.com (email|pass|refresh|client_id). */
  mailReaderLine?: string;
  action: MailOnlyLoginAction;
};

export async function runMailOnlyLogin(
  wsEndpoint: string,
  input: MailOnlyLoginInput,
): Promise<void> {
  const log = (...args: unknown[]) => console.log("[mail-login]", ...args);
  const browser = await chromium.connectOverCDP(wsEndpoint);
  try {
    const context = browser.contexts()[0] ?? (await browser.newContext());
    const typingFast = resolveHumanTypingPace() === "fast";

    if (input.action === "smail1s") {
      const line =
        input.mailReaderLine?.trim() ||
        [input.email.trim(), input.password].filter(Boolean).join("|");
      if (!line || !line.includes("|")) {
        throw new Error(
          "smail1s needs OAuth line (email|pass|refresh_token|client_id) in Notes or Mail reader line field.",
        );
      }
      log("Opening smail1s.com in dedicated tab");
      await runSmail1sMailboxCheckInContext(context, line, log);
      return;
    }

    if (input.mailProvider === "hotmail") {
      const line =
        input.mailReaderLine?.trim() ||
        [input.email.trim(), input.password, input.totp?.trim()]
          .filter(Boolean)
          .join("|");
      if (!line) {
        throw new Error("Hotmail/Outlook needs OAuth line for smail1s.");
      }
      log("Hotmail/Outlook → smail1s");
      await runSmail1sMailboxCheckInContext(context, line, log);
      return;
    }

    const gmailTab =
      context.pages().find((p) => !p.isClosed() && /google\.com/i.test(p.url())) ??
      (await context.newPage());
    gmailTab.setDefaultTimeout(30_000);
    log("Gmail login tab");
    await loginGoogleInPage(
      gmailTab,
      {
        email: input.email.trim(),
        password: input.password,
        totp: input.totp?.trim() ?? "",
        recoveryEmail: input.recoveryEmail?.trim(),
        mode: input.gmailVerificationMode,
        startAtGmail: true,
      },
      log,
      typingFast,
    );
    log("Gmail session saved (tab left open)");
  } finally {
    // connectOverCDP: never browser.close() — shuts down Dolphin profile window.
  }
}
