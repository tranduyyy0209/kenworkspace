"use client";

import { useCallback, useEffect, useState } from "react";
import { PreplyLoginPanel } from "@/components/dolphin/preply-login-panel";
import { PreplySectionTabs } from "@/components/dolphin/preply-section-tabs";
import type { DolphinProfileOption } from "@/components/dolphin/dolphin-profile-id-select";
import { authFetch, useAuth } from "@/lib/auth-context";
import { useI18n } from "@/components/i18n-provider";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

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
      <div className="mx-auto w-full">
        <PreplyLoginPanel
          dolphinProfiles={dolphinProfiles}
          dolphinProfilesLoading={dolphinProfilesLoading}
          dolphinProfilesError={dolphinProfilesError}
          onRetryDolphinProfiles={loadDolphinProfiles}
        />
      </div>
    </section>
  );
}
