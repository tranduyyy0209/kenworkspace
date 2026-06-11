"use client";

import { useCallback, useEffect, useState } from "react";
import { PreplyLoginPanel } from "@/components/dolphin/preply-login-panel";
import { PreplySectionTabs } from "@/components/dolphin/preply-section-tabs";
import type { DolphinProfileOption } from "@/components/dolphin/dolphin-profile-id-select";
import { authFetch, useAuth } from "@/lib/auth-context";
import { useI18n } from "@/components/i18n-provider";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";
import { MAIL_LOGIN_SLOTS } from "@/lib/dolphin/mail-login-draft";

export default function PreplyLoginPage() {
  const { t } = useI18n();
  const { user, isLoading: authLoading } = useAuth();
  const allowed =
    Boolean(user) && userHasPreplyFeatureAccess(user?.username);
  const [dolphinProfiles, setDolphinProfiles] = useState<DolphinProfileOption[] | null>(
    null,
  );
  const [dolphinProfilesLoading, setDolphinProfilesLoading] = useState(false);
  const [dolphinProfilesError, setDolphinProfilesError] = useState<string | null>(
    null,
  );

  const loadDolphinProfiles = useCallback(async () => {
    if (authLoading || !allowed) return;
    setDolphinProfilesError(null);
    setDolphinProfilesLoading(true);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 45_000);
    try {
      const res = await authFetch("/api/dolphin/list-profiles", {
        signal: controller.signal,
      });
      const json = (await res.json().catch(() => null)) as
        | { ok: true; profiles: DolphinProfileOption[] }
        | { ok: false; reason?: string }
        | null;
      if (!res.ok || !json?.ok) {
        setDolphinProfiles(null);
        setDolphinProfilesError(
          json && "reason" in json && json.reason
            ? json.reason
            : t("dolphinOpenProfileListLoadError"),
        );
        return;
      }
      setDolphinProfiles(json.profiles);
    } catch (e) {
      setDolphinProfiles(null);
      const aborted =
        e instanceof DOMException && e.name === "AbortError";
      setDolphinProfilesError(
        aborted
          ? t("dolphinOpenProfileListLoadTimeout")
          : t("dolphinOpenProfileListLoadError"),
      );
    } finally {
      window.clearTimeout(timer);
      setDolphinProfilesLoading(false);
    }
  }, [allowed, authLoading, t]);

  useEffect(() => {
    void loadDolphinProfiles();
  }, [loadDolphinProfiles]);

  return (
    <section className="mx-auto w-full max-w-6xl rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-700 dark:bg-zinc-900 md:p-5">
      <PreplySectionTabs />
      <h1 className="sr-only">{t("preplyLogin")}</h1>
      <div className="flex flex-col gap-8">
        {MAIL_LOGIN_SLOTS.map((slot, index) => (
          <div
            key={slot}
            className={
              index > 0
                ? "border-t border-zinc-200 pt-8 dark:border-zinc-700"
                : undefined
            }
          >
            <h2 className="mb-4 text-sm font-bold tracking-wide text-zinc-500 dark:text-zinc-400">
              {slot}
            </h2>
            <PreplyLoginPanel
              slot={slot}
              dolphinProfiles={dolphinProfiles}
              dolphinProfilesLoading={dolphinProfilesLoading}
              dolphinProfilesError={dolphinProfilesError}
              onRetryDolphinProfiles={loadDolphinProfiles}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
