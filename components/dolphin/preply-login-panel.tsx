"use client";

import { useCallback, useEffect, useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { toast } from "react-toastify";
import {
  DolphinProfileIdSelect,
  type DolphinProfileOption,
} from "@/components/dolphin/dolphin-profile-id-select";
import { DOLPHIN_INPUT_CLASS, Field } from "@/components/dolphin/shared/field";
import { authFetch, useAuth } from "@/lib/auth-context";
import { useI18n } from "@/components/i18n-provider";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";
import {
  readCachedDolphinWsEndpoint,
  writeCachedDolphinWsEndpoint,
} from "@/lib/dolphin/dolphin-ws-session-cache";

export function PreplyLoginPanel({
  dolphinProfiles,
  dolphinProfilesLoading,
  dolphinProfilesError,
  onRetryDolphinProfiles,
}: {
  dolphinProfiles: DolphinProfileOption[] | null;
  dolphinProfilesLoading?: boolean;
  dolphinProfilesError?: string | null;
  onRetryDolphinProfiles?: () => void;
}) {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const allowed =
    Boolean(user) && userHasPreplyFeatureAccess(user?.username);

  const [profileId, setProfileId] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [credsLoading, setCredsLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [credsMeta, setCredsMeta] = useState<{
    totp: string;
    mailProvider: "gmail" | "hotmail";
    mailReaderLine?: string;
  } | null>(null);

  const loadCredsFromNotes = useCallback(
    async (id: string) => {
      const pid = id.trim();
      if (!pid || !allowed) {
        setEmail("");
        setPassword("");
        setCredsMeta(null);
        return;
      }
      setCredsLoading(true);
      try {
        const res = await authFetch(
          `/api/dolphin/profile-creds?profileId=${encodeURIComponent(pid)}`,
        );
        const json = (await res.json().catch(() => null)) as
          | {
              ok: true;
              creds: {
                email: string;
                password: string;
                totp: string;
                mailProvider?: "gmail" | "hotmail";
                mailReaderLine?: string;
              } | null;
              reason?: string;
            }
          | { ok: false; reason?: string }
          | null;

        if (!res.ok || !json?.ok) {
          toast.error(
            json && "reason" in json && json.reason
              ? json.reason
              : t("preplyLoginCredsLoadFailed"),
          );
          return;
        }
        if (!json.creds) {
          toast.warning(json.reason ?? t("preplyLoginNoNotesCreds"));
          setEmail("");
          setPassword("");
          setCredsMeta(null);
          return;
        }
        setEmail(json.creds.email);
        setPassword(json.creds.password);
        setCredsMeta({
          totp: json.creds.totp,
          mailProvider: json.creds.mailProvider ?? "gmail",
          mailReaderLine: json.creds.mailReaderLine,
        });
      } catch {
        toast.error(t("preplyLoginCredsLoadFailed"));
      } finally {
        setCredsLoading(false);
      }
    },
    [allowed, t],
  );

  useEffect(() => {
    void loadCredsFromNotes(profileId);
  }, [profileId, loadCredsFromNotes]);

  async function handleLogin() {
    if (!allowed) return;
    const pid = profileId.trim();
    const em = email.trim();
    const pw = password;
    if (!pid) {
      toast.error(t("preplyLoginNeedProfile"));
      return;
    }
    if (!em || !pw) {
      toast.error(t("preplyLoginNeedEmailPassword"));
      return;
    }

    setBusy(true);
    const knownWsEndpoint = readCachedDolphinWsEndpoint(pid);
    const preplyLocale = locale === "vi" ? "vi" : "en";

    try {
      const preplyRes = await authFetch("/api/dolphin/preply-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: pid,
          email: em,
          password: pw,
          preplyLocale,
          ...(knownWsEndpoint ? { knownWsEndpoint } : {}),
        }),
      });
      const preplyJson = (await preplyRes.json().catch(() => null)) as
        | { ok: true; wsEndpoint?: string; reason?: string }
        | { ok: false; reason?: string; preplyUrl?: string }
        | null;

      if (preplyRes.ok && preplyJson?.ok) {
        if (preplyJson.wsEndpoint) {
          writeCachedDolphinWsEndpoint(pid, preplyJson.wsEndpoint);
        }
        toast.success(t("preplyLoginSuccess"));
        return;
      }

      const needsFullLogin =
        Boolean(credsMeta?.totp.trim()) ||
        credsMeta?.mailProvider === "hotmail" ||
        Boolean(credsMeta?.mailReaderLine?.trim());

      if (needsFullLogin && credsMeta) {
        const loginRes = await authFetch("/api/dolphin/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            profileId: pid,
            email: em,
            password: pw,
            totp: credsMeta.totp.trim(),
            mailProvider: credsMeta.mailProvider,
            ...(credsMeta.mailProvider === "hotmail" &&
            credsMeta.mailReaderLine?.trim()
              ? { mailReaderLine: credsMeta.mailReaderLine.trim() }
              : {}),
            ...(knownWsEndpoint ? { knownWsEndpoint } : {}),
          }),
        });
        const loginJson = (await loginRes.json().catch(() => null)) as
          | { ok: true; wsEndpoint?: string }
          | { ok: false; reason?: string }
          | null;
        if (loginRes.ok && loginJson?.ok) {
          if (loginJson.wsEndpoint) {
            writeCachedDolphinWsEndpoint(pid, loginJson.wsEndpoint);
          }
          toast.success(t("preplyLoginSuccess"));
          return;
        }
        toast.error(
          loginJson && "reason" in loginJson && loginJson.reason
            ? loginJson.reason
            : t("preplyLoginFailed"),
        );
        return;
      }

      toast.error(
        preplyJson && "reason" in preplyJson && preplyJson.reason
          ? preplyJson.reason
          : t("preplyLoginFailed"),
      );
    } catch {
      toast.error(t("preplyLoginFailed"));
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

  return (
    <div className="w-full overflow-visible rounded-xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
      <div className="space-y-3 p-3">
        <Field
          label={t("preplyLoginProfileLabel")}
          htmlFor="preply-login-profile"
        >
          <DolphinProfileIdSelect
            id="preply-login-profile"
            value={profileId}
            onChange={setProfileId}
            disabled={busy}
            profiles={dolphinProfiles}
            loading={dolphinProfilesLoading}
            error={dolphinProfilesError}
            onRetry={onRetryDolphinProfiles}
            retryLabel={t("dolphinOpenProfileListRetry")}
            roleHint="any"
            selectOnly
            pickLabel={t("dolphinOpenProfilePickProfile")}
            pickFromListLabel={t("dolphinOpenProfilePickFromList")}
            manualPlaceholder={t("dolphinOpenProfileIdPlaceholder")}
            inputClassName={DOLPHIN_INPUT_CLASS}
          />
        </Field>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t("preplyLoginEmail")} htmlFor="preply-login-email">
            <input
              id="preply-login-email"
              type="text"
              readOnly
              autoComplete="off"
              value={email}
              placeholder={
                credsLoading
                  ? t("preplyLoginLoadingNotes")
                  : t("preplyLoginShortHint")
              }
              disabled={busy || credsLoading || !profileId.trim()}
              className={`${DOLPHIN_INPUT_CLASS} cursor-default`}
            />
          </Field>
          <Field label={t("preplyLoginPassword")} htmlFor="preply-login-password">
            <div className="relative">
              <input
                id="preply-login-password"
                type={showPassword ? "text" : "password"}
                readOnly
                autoComplete="off"
                value={password}
                placeholder={
                  credsLoading
                    ? t("preplyLoginLoadingNotes")
                    : t("preplyLoginShortHint")
                }
                disabled={busy || credsLoading || !profileId.trim()}
                className={`${DOLPHIN_INPUT_CLASS} cursor-default pr-11`}
              />
              <button
                type="button"
                title={t("preplyLoginTogglePassword")}
                onClick={() => setShowPassword((v) => !v)}
                disabled={!password || credsLoading}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 disabled:opacity-40 dark:hover:bg-zinc-700 dark:hover:text-zinc-200"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden />
                )}
              </button>
            </div>
          </Field>
        </div>

        <p className="text-center text-[11px] text-zinc-500 dark:text-zinc-400">
          {t("preplyLoginShortHint")}
        </p>

        <button
          type="button"
          onClick={() => void handleLogin()}
          disabled={
            busy ||
            credsLoading ||
            !profileId.trim() ||
            !email.trim() ||
            !password
          }
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : null}
          {t("preplyLoginSubmit")}
        </button>
      </div>
    </div>
  );
}
