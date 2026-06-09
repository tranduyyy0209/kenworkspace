"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Mail } from "lucide-react";
import { toast } from "react-toastify";
import { DolphinHostingBanner } from "@/components/dolphin/dolphin-hosting-banner";
import { DolphinProxyFetchRow } from "@/components/dolphin/dolphin-proxy-fetch-row";
import {
  DOLPHIN_INPUT_CLASS,
  DOLPHIN_MONO_INPUT_CLASS,
  DOLPHIN_TEXTAREA_MONO_CLASS,
  Field,
} from "@/components/dolphin/shared/field";
import {
  createMailDolphinProfile,
  mailProfileNameFromEmail,
} from "@/lib/dolphin/create-mail-dolphin-profile";
import { parseProxyString } from "@/lib/dolphin/parsers";
import { authFetch, useAuth } from "@/lib/auth-context";
import { useI18n } from "@/components/i18n-provider";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";
import {
  readCachedDolphinWsEndpoint,
  writeCachedDolphinWsEndpoint,
} from "@/lib/dolphin/dolphin-ws-session-cache";
import { parseMailLoginLine } from "@/lib/dolphin/mail-login-line";
import {
  DEFAULT_MAIL_LOGIN_DRAFT,
  loadMailLoginDraft,
  saveMailLoginDraft,
} from "@/lib/dolphin/mail-login-draft";
import type { GmailVerificationMode } from "@/lib/dolphin/parse-profile-login-creds";
import type { NotesMailProvider } from "@/lib/dolphin/types";

export function MailLoginPanel() {
  const { t } = useI18n();
  const { user } = useAuth();
  const allowed =
    Boolean(user) && userHasPreplyFeatureAccess(user?.username);

  const [profileName, setProfileName] = useState(
    DEFAULT_MAIL_LOGIN_DRAFT.profileName,
  );
  const [mailProvider, setMailProvider] = useState<NotesMailProvider>(
    DEFAULT_MAIL_LOGIN_DRAFT.mailProvider,
  );
  const [gmailVerificationMode, setGmailVerificationMode] =
    useState<GmailVerificationMode>(DEFAULT_MAIL_LOGIN_DRAFT.gmailVerificationMode);
  const [notesLine, setNotesLine] = useState(DEFAULT_MAIL_LOGIN_DRAFT.notesLine);
  const [proxyLine, setProxyLine] = useState(DEFAULT_MAIL_LOGIN_DRAFT.proxyLine);
  const [busy, setBusy] = useState(false);
  const draftHydratedRef = useRef(false);

  useEffect(() => {
    const draft = loadMailLoginDraft();
    if (draft) {
      setProfileName(draft.profileName);
      setMailProvider(draft.mailProvider);
      setGmailVerificationMode(draft.gmailVerificationMode);
      setNotesLine(draft.notesLine);
      setProxyLine(draft.proxyLine);
    }
    draftHydratedRef.current = true;
  }, []);

  useEffect(() => {
    if (!draftHydratedRef.current) return;
    saveMailLoginDraft({
      profileName,
      proxyLine,
      mailProvider,
      gmailVerificationMode,
      notesLine,
    });
  }, [profileName, proxyLine, mailProvider, gmailVerificationMode, notesLine]);

  const parsed = useMemo(
    () => parseMailLoginLine(notesLine, gmailVerificationMode),
    [notesLine, gmailVerificationMode],
  );

  const ready = useMemo(() => {
    if (!parsed) return false;
    if (mailProvider === "hotmail") {
      return parsed.mailReaderLine.includes("|");
    }
    if (gmailVerificationMode === "recovery_email") {
      return Boolean(parsed.recoveryEmail.trim());
    }
    return Boolean(parsed.totpSecret.trim());
  }, [parsed, mailProvider, gmailVerificationMode]);

  const parsedProxy = useMemo(
    () => parseProxyString(proxyLine.trim()),
    [proxyLine],
  );

  async function handleOpenMail() {
    if (!allowed) return;
    const line = notesLine.trim();
    if (!line) {
      toast.error(t("mailLoginNeedPasteLine"));
      return;
    }
    if (!parsed || !ready) {
      toast.error(
        mailProvider === "hotmail"
          ? t("mailLoginNeedSmail1sLine")
          : gmailVerificationMode === "recovery_email"
            ? t("mailLoginNeedRecoveryEmail")
            : t("mailLoginNeedTotp"),
      );
      return;
    }
    if (!parsedProxy) {
      toast.error(t("mailLoginNeedProfileOrProxy"));
      return;
    }

    const action = mailProvider === "hotmail" ? "smail1s" : "gmail";
    setBusy(true);

    try {
      const created = await createMailDolphinProfile({
        name:
          profileName.trim() ||
          mailProfileNameFromEmail(parsed.email),
        proxy: parsedProxy,
        notesPipeLine: line,
      });
      if (!created.ok) {
        toast.error(created.reason || t("mailLoginCreateProfileFailed"));
        return;
      }
      const pid = created.profileId;

      const knownWsEndpoint = readCachedDolphinWsEndpoint(pid);

      const res = await authFetch("/api/dolphin/mail-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: pid,
          email: parsed.email,
          password: parsed.password,
          totp: parsed.totpSecret,
          recoveryEmail: parsed.recoveryEmail,
          gmailVerificationMode,
          mailProvider,
          mailReaderLine: parsed.mailReaderLine,
          action,
          ...(knownWsEndpoint ? { knownWsEndpoint } : {}),
        }),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok: true; wsEndpoint?: string }
        | { ok: false; reason?: string }
        | null;

      if (res.ok && json?.ok) {
        if (json.wsEndpoint) {
          writeCachedDolphinWsEndpoint(pid, json.wsEndpoint);
        }
        toast.success(
          action === "smail1s"
            ? t("mailLoginSmail1sSuccess")
            : t("mailLoginGmailSuccess"),
        );
        return;
      }
      toast.error(
        json && "reason" in json && json.reason
          ? json.reason
          : t("mailLoginFailed"),
      );
    } catch {
      toast.error(t("mailLoginFailed"));
    } finally {
      setBusy(false);
    }
  }

  if (!allowed) {
    return (
      <p className="text-center text-sm text-zinc-600 dark:text-zinc-400">
        {t("dolphinOpenProfileForbiddenHint")}
      </p>
    );
  }

  const inputDisabled = busy;
  const submitDisabled = busy || !notesLine.trim() || !ready || !parsedProxy;
  const submitLabel =
    mailProvider === "hotmail"
      ? t("mailLoginOpenSmail1sSubmit")
      : t("mailLoginGmailSubmit");

  return (
    <div className="w-full overflow-visible rounded-xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
      <div className="border-b border-zinc-100 px-3 py-2.5 dark:border-zinc-800">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">
            <Mail className="h-4 w-4" strokeWidth={2} aria-hidden />
          </span>
          <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
            {t("mailLoginTitle")}
          </p>
        </div>
      </div>

      <div className="space-y-3 p-3">
        <DolphinHostingBanner />

        <Field label={t("mailLoginProfileNameLabel")} htmlFor="mail-login-profile-name">
          <input
            id="mail-login-profile-name"
            type="text"
            value={profileName}
            onChange={(e) => setProfileName(e.target.value)}
            placeholder={t("mailLoginProfileNamePlaceholder")}
            disabled={inputDisabled}
            className={DOLPHIN_INPUT_CLASS}
            autoComplete="off"
            spellCheck={false}
          />
          <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
            {t("mailLoginProfileNameHint")}
          </p>
        </Field>

        <DolphinProxyFetchRow
          value={proxyLine}
          onChange={setProxyLine}
          disabled={inputDisabled}
          inputId="mail-login-proxy"
          inputClassName={DOLPHIN_MONO_INPUT_CLASS}
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t("mailLoginProviderLabel")} htmlFor="mail-login-provider">
            <select
              id="mail-login-provider"
              className={DOLPHIN_INPUT_CLASS}
              value={mailProvider}
              disabled={inputDisabled}
              onChange={(e) =>
                setMailProvider(e.target.value === "hotmail" ? "hotmail" : "gmail")
              }
            >
              <option value="gmail">{t("mailLoginProviderGmail")}</option>
              <option value="hotmail">{t("mailLoginProviderOutlook")}</option>
            </select>
          </Field>
          {mailProvider === "gmail" ? (
            <Field label={t("mailLoginGmailVerifyLabel")} htmlFor="mail-login-gmail-mode">
              <select
                id="mail-login-gmail-mode"
                className={DOLPHIN_INPUT_CLASS}
                value={gmailVerificationMode}
                disabled={inputDisabled}
                onChange={(e) =>
                  setGmailVerificationMode(
                    e.target.value === "recovery_email" ? "recovery_email" : "totp",
                  )
                }
              >
                <option value="totp">{t("mailLoginGmailModeTotp")}</option>
                <option value="recovery_email">
                  {t("mailLoginGmailModeRecovery")}
                </option>
              </select>
            </Field>
          ) : null}
        </div>

        <Field label={t("mailLoginPasteLabel")} htmlFor="mail-login-paste">
          <textarea
            id="mail-login-paste"
            rows={4}
            value={notesLine}
            onChange={(e) => setNotesLine(e.target.value)}
            placeholder={t("mailLoginPastePlaceholder")}
            disabled={inputDisabled}
            className={DOLPHIN_TEXTAREA_MONO_CLASS}
            spellCheck={false}
          />
          {notesLine.trim() && !parsed ? (
            <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
              {t("mailLoginPasteParseFailed")}
            </p>
          ) : null}
        </Field>

        <button
          type="button"
          onClick={() => void handleOpenMail()}
          disabled={submitDisabled}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
          {submitLabel}
        </button>
      </div>
    </div>
  );
}
