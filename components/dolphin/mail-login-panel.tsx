"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { Loader2 } from "lucide-react";
import { toast } from "react-toastify";
import { DolphinHostingBanner } from "@/components/dolphin/dolphin-hosting-banner";
import { DolphinProxyFetchRow } from "@/components/dolphin/dolphin-proxy-fetch-row";
import {
  DOLPHIN_TOOL_COMPACT_BTN_PRIMARY_CLASS,
  DOLPHIN_TOOL_COMPACT_BTN_SECONDARY_CLASS,
  DOLPHIN_TOOL_COMPACT_MONO_CLASS,
  DOLPHIN_TOOL_DENSE_INPUT_CLASS,
  DOLPHIN_TOOL_DENSE_SELECT_CLASS,
  DOLPHIN_TOOL_DENSE_SECTION_CLASS,
  DOLPHIN_TOOL_DENSE_STACK_CLASS,
  DOLPHIN_TOOL_GROW_CLASS,
  DOLPHIN_TOOL_PRIMARY_BTN_CLASS,
  DOLPHIN_TOOL_ROW_CLASS,
  DOLPHIN_TOOL_SECTION_CLASS,
  DOLPHIN_TOOL_SECTION_INNER_CLASS,
  DOLPHIN_TOOL_SECTION_TITLE_CLASS,
  DOLPHIN_TOOL_SELECT_CLASS,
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
  mailLoginSlotNumber,
  saveMailLoginDraft,
  type MailLoginSlot,
} from "@/lib/dolphin/mail-login-draft";
import { saveMailLoginHandoff } from "@/lib/dolphin/mail-login-handoff";
import type { GmailVerificationMode } from "@/lib/dolphin/parse-profile-login-creds";
import type { NotesMailProvider } from "@/lib/dolphin/types";
import { normalizeNotesMailPoolLine } from "@/lib/dolphin/notes-mail-pool-db";
import { useMailLoginPool } from "@/components/dolphin/mail-login-pool-provider";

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

export type MailLoginRunResult =
  | "success"
  | "failed"
  | "skipped"
  | "invalid"
  | "cancelled";

export type MailLoginPanelHandle = {
  isReady: () => boolean;
  isBusy: () => boolean;
  cancel: () => void;
  runIfReady: (opts?: {
    quietToasts?: boolean;
    stopProfileAfter?: boolean;
  }) => Promise<MailLoginRunResult>;
};

type PanelProps = {
  slot?: MailLoginSlot;
  showBanner?: boolean;
  /** Hide per-slot submit — use page-level batch button instead. */
  hideSubmit?: boolean;
  /** Tighter popup layout — smaller fields and sections. */
  dense?: boolean;
  onProviderChange?: (provider: NotesMailProvider) => void;
};

export const MailLoginPanel = forwardRef<MailLoginPanelHandle, PanelProps>(
  function MailLoginPanel(
    {
      slot = "A",
      showBanner = true,
      hideSubmit = false,
      dense = false,
      onProviderChange,
    },
    ref,
  ) {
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
  const runInFlightRef = useRef(false);
  const runAbortRef = useRef<AbortController | null>(null);
  const activeProfileIdRef = useRef<string | null>(null);
  const [notesMailPoolMsg, setNotesMailPoolMsg] = useState<string | null>(null);
  const draftHydratedRef = useRef(false);
  const { getPoolCount, setPoolCount, refreshPoolCount } = useMailLoginPool();
  const notesMailPoolCount = getPoolCount(mailProvider);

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

  useEffect(() => {
    onProviderChange?.(mailProvider);
  }, [mailProvider, onProviderChange]);

  const refreshNotesMailPool = useCallback(() => {
    void refreshPoolCount(mailProvider).catch(() => {
      setNotesMailPoolMsg("Could not load mail pool.");
    });
  }, [mailProvider, refreshPoolCount]);

  useEffect(() => {
    if (notesMailPoolCount == null) {
      refreshNotesMailPool();
    }
  }, [mailProvider, notesMailPoolCount, refreshNotesMailPool]);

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
        if (typeof data?.count === "number") setPoolCount(mailProvider, data.count);
        window.setTimeout(() => setNotesMailPoolMsg(null), 1600);
      })
      .catch(() => {
        setNotesMailPoolMsg("Failed to add to pool.");
        window.setTimeout(() => setNotesMailPoolMsg(null), 2000);
      });
  }, [notesLine, mailProvider, setPoolCount]);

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
        setPoolCount(mailProvider, 0);
        setNotesMailPoolMsg("Pool cleared.");
        window.setTimeout(() => setNotesMailPoolMsg(null), 1600);
      })
      .catch(() => {
        setNotesMailPoolMsg("Failed to clear pool.");
        window.setTimeout(() => setNotesMailPoolMsg(null), 2000);
      });
  }, [mailProvider, setPoolCount]);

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
          setPoolCount(mailProvider, 0);
          setNotesMailPoolMsg("Pool is empty.");
          window.setTimeout(() => setNotesMailPoolMsg(null), 1600);
          return;
        }
        setNotesLine(line);
        if (typeof data?.count === "number") {
          setPoolCount(mailProvider, data.count);
        } else {
          setPoolCount(
            mailProvider,
            Math.max(0, (notesMailPoolCount ?? 1) - 1),
          );
        }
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
  }, [mailProvider, notesMailPoolCount, setPoolCount]);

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

  const clearRunState = useCallback(() => {
    runInFlightRef.current = false;
    setBusy(false);
    runAbortRef.current = null;
    activeProfileIdRef.current = null;
  }, []);

  const cancelRun = useCallback(() => {
    const ac = runAbortRef.current;
    const profileId = activeProfileIdRef.current;
    ac?.abort();
    clearRunState();
    if (profileId) {
      void authFetch("/api/dolphin/stop-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId }),
      }).catch(() => {});
    }
  }, [clearRunState]);

  async function handleOpenMailInner(opts?: {
    quietToasts?: boolean;
    stopProfileAfter?: boolean;
  }): Promise<MailLoginRunResult> {
    if (!allowed || runInFlightRef.current) return "skipped";
    const line = notesLine.trim();
    if (!line) {
      if (!opts?.quietToasts) toast.error(t("mailLoginNeedPasteLine"));
      return "invalid";
    }
    if (!parsed || !ready) {
      if (!opts?.quietToasts) {
        toast.error(
          mailProvider === "hotmail"
            ? t("mailLoginNeedSmail1sLine")
            : gmailVerificationMode === "recovery_email"
              ? t("mailLoginNeedRecoveryEmail")
              : t("mailLoginNeedTotp"),
        );
      }
      return "invalid";
    }
    if (!parsedProxy) {
      if (!opts?.quietToasts) toast.error(t("mailLoginNeedProfileOrProxy"));
      return "invalid";
    }

    const action = mailProvider === "hotmail" ? "smail1s" : "gmail";
    const ac = new AbortController();
    runAbortRef.current = ac;
    runInFlightRef.current = true;
    setBusy(true);

    try {
      const created = await createMailDolphinProfile({
        name:
          profileName.trim() ||
          mailProfileNameFromEmail(parsed.email),
        proxy: parsedProxy,
        notesPipeLine: line,
        signal: ac.signal,
      });
      if (ac.signal.aborted) return "cancelled";
      if (!created.ok) {
        if (!opts?.quietToasts) {
          toast.error(created.reason || t("mailLoginCreateProfileFailed"));
        }
        return "failed";
      }
      const pid = created.profileId;
      activeProfileIdRef.current = pid;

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
        signal: ac.signal,
      });
      if (ac.signal.aborted) return "cancelled";
      const json = (await res.json().catch(() => null)) as
        | { ok: true; wsEndpoint?: string; poolCount?: number }
        | { ok: false; reason?: string }
        | null;

      if (res.ok && json?.ok) {
        if (json.wsEndpoint) {
          writeCachedDolphinWsEndpoint(pid, json.wsEndpoint);
        }
        if (typeof json.poolCount === "number") {
          setPoolCount(mailProvider, json.poolCount);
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
        if (opts?.stopProfileAfter) {
          await authFetch("/api/dolphin/stop-profile", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ profileId: pid }),
          }).catch(() => {});
        }
        if (!opts?.quietToasts) {
          toast.success(
            action === "smail1s"
              ? t("mailLoginSmail1sSuccess")
              : t("mailLoginGmailSuccess"),
          );
        }
        setNotesLine("");
        activeProfileIdRef.current = null;
        return "success";
      }
      if (!opts?.quietToasts) {
        toast.error(
          json && "reason" in json && json.reason
            ? json.reason
            : t("mailLoginFailed"),
        );
      }
      return "failed";
    } catch (err) {
      if (
        ac.signal.aborted ||
        (err instanceof DOMException && err.name === "AbortError")
      ) {
        return "cancelled";
      }
      if (!opts?.quietToasts) toast.error(t("mailLoginFailed"));
      return "failed";
    } finally {
      if (runAbortRef.current === ac) {
        clearRunState();
      }
    }
  }

  const handleOpenMail = useCallback(
    (opts?: { quietToasts?: boolean; stopProfileAfter?: boolean }) =>
      handleOpenMailInner(opts),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reads latest form state each run
    [
      allowed,
      notesLine,
      parsed,
      ready,
      parsedProxy,
      mailProvider,
      gmailVerificationMode,
      profileName,
      t,
    ],
  );

  const submitDisabled = !notesLine.trim() || !ready || !parsedProxy;

  const accountPlaceholder = useMemo(() => {
    if (mailProvider === "hotmail") {
      return t("mailLoginPastePlaceholderOutlook");
    }
    return gmailVerificationMode === "recovery_email"
      ? t("mailLoginPastePlaceholderGmailRecovery")
      : t("mailLoginPastePlaceholderGmailTotp");
  }, [mailProvider, gmailVerificationMode, t]);

  useImperativeHandle(
    ref,
    () => ({
      isReady: () => !submitDisabled && !busy && !runInFlightRef.current,
      isBusy: () => busy || runInFlightRef.current,
      cancel: cancelRun,
      runIfReady: (opts) => handleOpenMail(opts),
    }),
    [submitDisabled, busy, handleOpenMail, cancelRun],
  );

  if (!allowed) {
    return (
      <p className="text-center text-sm text-zinc-600 dark:text-zinc-400">
        {t("dolphinOpenProfileForbiddenHint")}
      </p>
    );
  }

  const submitLabel =
    mailProvider === "hotmail"
      ? t("mailLoginOpenSmail1sSubmit")
      : t("mailLoginGmailSubmit");

  const accountFieldLabel =
    mailProvider === "hotmail"
      ? t("mailLoginReaderLineLabel")
      : t("mailLoginPasteLabel");

  const parseFailedHint =
    mailProvider === "hotmail"
      ? t("mailLoginNeedSmail1sLine")
      : t("mailLoginPasteParseFailed");

  const idPrefix = `mail-login-${slot.toLowerCase()}`;
  const stackClass = dense ? DOLPHIN_TOOL_DENSE_STACK_CLASS : DOLPHIN_TOOL_STACK_CLASS;
  const sectionClass = dense
    ? DOLPHIN_TOOL_DENSE_SECTION_CLASS
    : DOLPHIN_TOOL_SECTION_CLASS;
  const profileInputClass = dense ? DOLPHIN_TOOL_DENSE_INPUT_CLASS : DOLPHIN_TOOL_GROW_CLASS;
  const selectClass = dense
    ? DOLPHIN_TOOL_DENSE_SELECT_CLASS
    : DOLPHIN_TOOL_SELECT_CLASS;
  const fieldCompact = dense;
  const rowClass = dense
    ? "flex w-full min-w-0 flex-wrap items-stretch gap-2"
    : DOLPHIN_TOOL_ROW_CLASS;

  return (
    <div className={stackClass}>
      {showBanner ? <DolphinHostingBanner /> : null}

      <section className={sectionClass}>
        <h3 className={DOLPHIN_TOOL_SECTION_TITLE_CLASS}>
          {t("mailLoginSectionProfile")}
        </h3>
        <div className={DOLPHIN_TOOL_SECTION_INNER_CLASS}>
          <div className={rowClass}>
            <Field
              label={t("mailLoginProfileNameLabel")}
              htmlFor={`${idPrefix}-profile-name`}
              className="min-w-0 flex-[1.6]"
              compact={fieldCompact}
            >
              <input
                id={`${idPrefix}-profile-name`}
                type="text"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                placeholder={t("mailLoginProfileNamePlaceholder")}
                disabled={false}
                className={profileInputClass}
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
            <Field
              label={t("mailLoginProviderLabel")}
              htmlFor={`${idPrefix}-provider`}
              className="min-w-0 flex-1 sm:min-w-[9rem]"
              compact={fieldCompact}
            >
              <select
                id={`${idPrefix}-provider`}
                className={selectClass}
                value={mailProvider}
                onChange={(e) =>
                  setMailProvider(
                    e.target.value === "hotmail" ? "hotmail" : "gmail",
                  )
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
                className="min-w-0 flex-1 sm:min-w-[10rem]"
                compact={fieldCompact}
              >
                <select
                  id={`${idPrefix}-gmail-mode`}
                  className={selectClass}
                  value={gmailVerificationMode}
                  onChange={(e) =>
                    setGmailVerificationMode(
                      e.target.value === "recovery_email"
                        ? "recovery_email"
                        : "totp",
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
        </div>
      </section>

      <section className={sectionClass}>
        <h3 className={DOLPHIN_TOOL_SECTION_TITLE_CLASS}>
          {t("mailLoginSectionProxy")}
        </h3>
        <DolphinProxyFetchRow
          value={proxyLine}
          onChange={setProxyLine}
          inputId={`${idPrefix}-proxy`}
          inputClassName={DOLPHIN_TOOL_COMPACT_MONO_CLASS}
        />
      </section>

      <section className={sectionClass}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className={`${DOLPHIN_TOOL_SECTION_TITLE_CLASS} mb-0`}>
            {t("mailLoginSectionAccounts")}
          </h3>
          <button
            type="button"
            onClick={refreshNotesMailPool}
            title="Refresh shared pool count (all accounts)"
            className="text-xs font-medium text-zinc-500 transition hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200"
          >
            {t("mailLoginPoolCount").replace("{n}", poolCountLabel)}
          </button>
        </div>
        <div className={DOLPHIN_TOOL_SECTION_INNER_CLASS}>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <Field
              label={accountFieldLabel}
              htmlFor={`${idPrefix}-paste`}
              compact
              className="min-w-0 flex-1"
            >
              <input
                id={`${idPrefix}-paste`}
                type="text"
                value={notesLine}
                onChange={(e) => setNotesLine(e.target.value)}
                placeholder={accountPlaceholder}
                className={DOLPHIN_TOOL_COMPACT_MONO_CLASS}
                spellCheck={false}
                autoComplete="off"
              />
            </Field>
            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={addNotesMailPool}
                className={DOLPHIN_TOOL_COMPACT_BTN_PRIMARY_CLASS}
                title="Paste a line above, then add to pool"
              >
                {t("mailLoginPoolAdd")}
              </button>
              <button
                type="button"
                onClick={drawNotesMailPool}
                disabled={(notesMailPoolCount ?? 0) === 0}
                className={DOLPHIN_TOOL_COMPACT_BTN_SECONDARY_CLASS}
                title="Pick one random line — removed from pool immediately"
              >
                {t("mailLoginPoolRandom")}
              </button>
              <button
                type="button"
                onClick={clearNotesMailPool}
                disabled={(notesMailPoolCount ?? 0) === 0}
                className={DOLPHIN_TOOL_COMPACT_BTN_SECONDARY_CLASS}
                title="Clear all lines in pool for this mail type"
              >
                {t("mailLoginPoolClear")}
              </button>
            </div>
          </div>

          {notesMailPoolMsg ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {notesMailPoolMsg}
            </p>
          ) : null}
          {!dense && mailProvider === "hotmail" ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {t("mailLoginReaderLineHint")}
            </p>
          ) : null}
          {notesLine.trim() && !parsed ? (
            <p className="text-xs text-amber-700 dark:text-amber-300">
              {parseFailedHint}
            </p>
          ) : null}
        </div>
      </section>

      {hideSubmit && busy ? (
        <p className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          {mailProvider === "hotmail"
            ? t("mailLoginSlotRunningOutlook").replace(
                "{n}",
                String(mailLoginSlotNumber(slot)),
              )
            : t("mailLoginSlotRunning").replace(
                "{n}",
                String(mailLoginSlotNumber(slot)),
              )}
        </p>
      ) : null}

      {!hideSubmit ? (
        <section className={DOLPHIN_TOOL_SECTION_CLASS}>
          <h3 className={DOLPHIN_TOOL_SECTION_TITLE_CLASS}>
            {t("mailLoginSectionRun")}
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleOpenMail()}
              disabled={submitDisabled || busy}
              className={DOLPHIN_TOOL_PRIMARY_BTN_CLASS}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
              {submitLabel}
            </button>
            {busy ? (
              <button
                type="button"
                onClick={cancelRun}
                className={DOLPHIN_TOOL_COMPACT_BTN_SECONDARY_CLASS}
              >
                {t("mailLoginBatchCancel")}
              </button>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  );
});
