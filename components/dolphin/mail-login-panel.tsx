"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "react-toastify";
import { DolphinHostingBanner } from "@/components/dolphin/dolphin-hosting-banner";
import { DolphinProxyFetchRow } from "@/components/dolphin/dolphin-proxy-fetch-row";
import {
  DOLPHIN_TOOL_GROW_CLASS,
  DOLPHIN_TOOL_GROW_MONO_CLASS,
  DOLPHIN_TOOL_SELECT_CLASS,
  DOLPHIN_TOOL_POOL_BTN_CLASS,
  DOLPHIN_TOOL_POOL_BTN_SECONDARY_CLASS,
  DOLPHIN_TOOL_PRIMARY_BTN_CLASS,
  DOLPHIN_TOOL_ROW_CLASS,
  DOLPHIN_TOOL_STACK_CLASS,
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
  type MailLoginSlot,
} from "@/lib/dolphin/mail-login-draft";
import { saveMailLoginHandoff } from "@/lib/dolphin/mail-login-handoff";
import type { GmailVerificationMode } from "@/lib/dolphin/parse-profile-login-creds";
import type { NotesMailProvider } from "@/lib/dolphin/types";
import { normalizeNotesMailPoolLine } from "@/lib/dolphin/notes-mail-pool-db";

function normalizeMailPoolLines(raw: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const line of raw.split(/\r?\n/)) {
    const v = normalizeNotesMailPoolLine(line);
    if (!v || seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

export function MailLoginPanel({
  slot = "A",
  showBanner = true,
}: {
  slot?: MailLoginSlot;
  showBanner?: boolean;
}) {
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
  const [notesMailPoolCount, setNotesMailPoolCount] = useState<number | null>(
    null,
  );
  const [notesMailPoolMsg, setNotesMailPoolMsg] = useState<string | null>(null);
  const draftHydratedRef = useRef(false);

  useEffect(() => {
    const draft = loadMailLoginDraft(slot);
    if (draft) {
      setProfileName(draft.profileName);
      setMailProvider(draft.mailProvider);
      setGmailVerificationMode(draft.gmailVerificationMode);
      setNotesLine(draft.notesLine);
      setProxyLine(draft.proxyLine);
    }
    draftHydratedRef.current = true;
  }, [slot]);

  useEffect(() => {
    if (!draftHydratedRef.current) return;
    saveMailLoginDraft(
      {
        profileName,
        proxyLine,
        mailProvider,
        gmailVerificationMode,
        notesLine,
      },
      slot,
    );
  }, [profileName, proxyLine, mailProvider, gmailVerificationMode, notesLine, slot]);

  const refreshNotesMailPool = useCallback(() => {
    void authFetch(`/api/dolphin/notes-mail-pool?provider=${mailProvider}`, {
      cache: "no-store",
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as
          | { count?: number; error?: string }
          | null;
        if (!res.ok) {
          setNotesMailPoolCount(null);
          setNotesMailPoolMsg(
            data?.error ||
              "Pool unavailable — run scripts/sql/dolphin_notes_mail_pool.sql in Supabase.",
          );
          return;
        }
        setNotesMailPoolCount(
          typeof data?.count === "number" ? data.count : 0,
        );
      })
      .catch(() => {
        setNotesMailPoolCount(null);
        setNotesMailPoolMsg("Could not load mail pool.");
      });
  }, [mailProvider]);

  useEffect(() => {
    setNotesMailPoolCount(null);
    refreshNotesMailPool();
  }, [refreshNotesMailPool]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshNotesMailPool();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refreshNotesMailPool]);

  const poolCountLabel = useMemo(() => {
    if (notesMailPoolCount == null) return "…";
    return String(notesMailPoolCount);
  }, [notesMailPoolCount]);

  const addNotesMailPool = useCallback(() => {
    const incoming = normalizeMailPoolLines(notesLine);
    if (incoming.length === 0) {
      setNotesMailPoolMsg("Paste some lines first.");
      return;
    }
    void authFetch("/api/dolphin/notes-mail-pool", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider: mailProvider,
        lines: incoming,
      }),
      cache: "no-store",
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as
          | { added?: number; count?: number; error?: string }
          | null;
        if (!res.ok) {
          setNotesMailPoolMsg(data?.error || "Failed to add to pool.");
          window.setTimeout(() => setNotesMailPoolMsg(null), 2000);
          return;
        }
        setNotesLine("");
        const added = typeof data?.added === "number" ? data.added : incoming.length;
        setNotesMailPoolMsg(`Added ${added}.`);
        if (typeof data?.count === "number") setNotesMailPoolCount(data.count);
        window.setTimeout(() => setNotesMailPoolMsg(null), 1600);
      })
      .catch(() => {
        setNotesMailPoolMsg("Failed to add to pool.");
        window.setTimeout(() => setNotesMailPoolMsg(null), 2000);
      });
  }, [notesLine, mailProvider]);

  const clearNotesMailPool = useCallback(() => {
    setNotesMailPoolMsg(null);
    void authFetch(`/api/dolphin/notes-mail-pool?provider=${mailProvider}`, {
      method: "DELETE",
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) {
          setNotesMailPoolMsg("Failed to clear pool.");
          window.setTimeout(() => setNotesMailPoolMsg(null), 2000);
          return;
        }
        setNotesMailPoolCount(0);
        setNotesMailPoolMsg("Pool cleared.");
        window.setTimeout(() => setNotesMailPoolMsg(null), 1600);
      })
      .catch(() => {
        setNotesMailPoolMsg("Failed to clear pool.");
        window.setTimeout(() => setNotesMailPoolMsg(null), 2000);
      });
  }, [mailProvider]);

  const drawNotesMailPool = useCallback(() => {
    setNotesMailPoolMsg(null);
    void authFetch("/api/dolphin/notes-mail-pool/draw", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: mailProvider }),
      cache: "no-store",
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as
          | { line?: string | null; count?: number; error?: string }
          | null;
        if (!res.ok) {
          setNotesMailPoolMsg(data?.error || "Failed to draw.");
          window.setTimeout(() => setNotesMailPoolMsg(null), 2000);
          return;
        }
        const line = typeof data?.line === "string" ? data.line : null;
        if (!line) {
          setNotesMailPoolCount(0);
          setNotesMailPoolMsg("Pool is empty.");
          window.setTimeout(() => setNotesMailPoolMsg(null), 1600);
          return;
        }
        setNotesLine(line);
        setNotesMailPoolCount((prev) =>
          typeof data?.count === "number"
            ? data.count
            : Math.max(0, (prev ?? 1) - 1),
        );
        setNotesMailPoolMsg(
          typeof data?.count === "number"
            ? `Drawn — removed from pool (${data.count} left).`
            : "Drawn — removed from pool.",
        );
        window.setTimeout(() => setNotesMailPoolMsg(null), 1600);
      })
      .catch(() => {
        setNotesMailPoolMsg("Failed to draw.");
        window.setTimeout(() => setNotesMailPoolMsg(null), 2000);
      });
  }, [mailProvider]);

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
          profileName:
            profileName.trim() ||
            mailProfileNameFromEmail(parsed.email),
          email: parsed.email,
          password: parsed.password,
          totp: parsed.totpSecret,
          recoveryEmail: parsed.recoveryEmail,
          gmailVerificationMode,
          mailProvider,
          mailReaderLine: parsed.mailReaderLine,
          action,
          poolConsumeLine: line,
          ...(knownWsEndpoint ? { knownWsEndpoint } : {}),
        }),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok: true; wsEndpoint?: string; poolCount?: number }
        | { ok: false; reason?: string }
        | null;

      if (res.ok && json?.ok) {
        if (json.wsEndpoint) {
          writeCachedDolphinWsEndpoint(pid, json.wsEndpoint);
        }
        if (typeof json.poolCount === "number") {
          setNotesMailPoolCount(json.poolCount);
        }
        saveMailLoginHandoff({
          profileId: pid,
          profileName:
            profileName.trim() ||
            mailProfileNameFromEmail(parsed.email),
          mailProvider,
          gmailVerificationMode,
          notesLine: line,
          mailReaderLine: parsed.mailReaderLine,
          email: parsed.email,
          password: parsed.password,
          totpSecret: parsed.totpSecret,
          recoveryEmail: parsed.recoveryEmail,
          completedAt: new Date().toISOString(),
        });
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

  const idPrefix = `mail-login-${slot.toLowerCase()}`;

  return (
    <div className={DOLPHIN_TOOL_STACK_CLASS}>
      {showBanner ? <DolphinHostingBanner /> : null}

      <div className={DOLPHIN_TOOL_ROW_CLASS}>
        <Field
          label={t("mailLoginProfileNameLabel")}
          htmlFor={`${idPrefix}-profile-name`}
          className="min-w-0 flex-[1.6]"
        >
          <input
            id={`${idPrefix}-profile-name`}
            type="text"
            value={profileName}
            onChange={(e) => setProfileName(e.target.value)}
            placeholder={t("mailLoginProfileNamePlaceholder")}
            disabled={inputDisabled}
            className={DOLPHIN_TOOL_GROW_CLASS}
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
        <Field
          label={t("mailLoginProviderLabel")}
          htmlFor={`${idPrefix}-provider`}
          className="min-w-0 flex-1 sm:min-w-[11rem]"
        >
          <select
            id={`${idPrefix}-provider`}
            className={DOLPHIN_TOOL_SELECT_CLASS}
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
          <Field
            label={t("mailLoginGmailVerifyLabel")}
            htmlFor={`${idPrefix}-gmail-mode`}
            className="min-w-0 flex-1 sm:min-w-[12rem]"
          >
            <select
              id={`${idPrefix}-gmail-mode`}
              className={DOLPHIN_TOOL_SELECT_CLASS}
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

      <DolphinProxyFetchRow
        value={proxyLine}
        onChange={setProxyLine}
        disabled={inputDisabled}
        inputId={`${idPrefix}-proxy`}
        inputClassName={DOLPHIN_TOOL_GROW_MONO_CLASS}
      />

      <div className={DOLPHIN_TOOL_ROW_CLASS}>
        <span className="flex h-11 shrink-0 items-center text-sm font-semibold text-zinc-600 dark:text-zinc-300">
          {t("mailLoginPasteLabel")}
        </span>
        <button
          type="button"
          onClick={refreshNotesMailPool}
          disabled={inputDisabled}
          title="Refresh shared pool count (all accounts)"
          className="flex h-11 shrink-0 items-center text-sm text-zinc-400 transition hover:text-zinc-600 disabled:opacity-40 dark:text-zinc-500 dark:hover:text-zinc-300"
        >
          Pool: {poolCountLabel}
        </button>
        <button
          type="button"
          onClick={addNotesMailPool}
          disabled={inputDisabled}
          className={DOLPHIN_TOOL_POOL_BTN_CLASS}
          title="Paste lines above, then add to pool"
        >
          Add
        </button>
        <button
          type="button"
          onClick={drawNotesMailPool}
          disabled={inputDisabled || (notesMailPoolCount ?? 0) === 0}
          className={DOLPHIN_TOOL_POOL_BTN_SECONDARY_CLASS}
          title="Pick one random line — removed from pool immediately"
        >
          Random
        </button>
        <button
          type="button"
          onClick={clearNotesMailPool}
          disabled={inputDisabled || (notesMailPoolCount ?? 0) === 0}
          className={DOLPHIN_TOOL_POOL_BTN_SECONDARY_CLASS}
          title="Clear all lines in pool for this mail type"
        >
          Clear
        </button>
        <input
          id={`${idPrefix}-paste`}
          type="text"
          value={notesLine}
          onChange={(e) => setNotesLine(e.target.value)}
          placeholder={t("mailLoginPastePlaceholder")}
          disabled={inputDisabled}
          className={DOLPHIN_TOOL_GROW_MONO_CLASS}
          spellCheck={false}
          autoComplete="off"
        />
      </div>
      {notesMailPoolMsg ? (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">{notesMailPoolMsg}</p>
      ) : null}
      {notesLine.trim() && !parsed ? (
        <p className="text-xs text-amber-700 dark:text-amber-300">
          {t("mailLoginPasteParseFailed")}
        </p>
      ) : null}

      <button
        type="button"
        onClick={() => void handleOpenMail()}
        disabled={submitDisabled}
        className={DOLPHIN_TOOL_PRIMARY_BTN_CLASS}
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
        {submitLabel}
      </button>
    </div>
  );
}
