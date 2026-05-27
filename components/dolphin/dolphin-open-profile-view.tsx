"use client";

import { useCallback, useEffect, useState } from "react";
import { authFetch, useAuth } from "@/lib/auth-context";
import { useI18n } from "@/components/i18n-provider";
import type { DolphinProfileOption } from "@/components/dolphin/dolphin-profile-id-select";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";
import {
  DolphinOpenProfilePairPanel,
  DOLPHIN_OPEN_PROFILE_LEGACY_KEYS,
  dolphinProfilePanelKeys,
} from "@/components/dolphin/dolphin-open-profile-pair-panel";

export function DolphinOpenProfileView({
  variant = "page",
  preplyLessonChatsLayout = false,
}: {
  /** `embedded`: smaller heading when stacked under another page (e.g. Preply lesson chats). */
  variant?: "page" | "embedded";
  /** One tutor/student pair + always open lesson tab then Messages (Preply lesson chats page). */
  preplyLessonChatsLayout?: boolean;
}) {
  const { t } = useI18n();
  const { user } = useAuth();
  const allowed = Boolean(user) && userHasPreplyFeatureAccess(user?.username);

  const [dolphinProfiles, setDolphinProfiles] = useState<
    DolphinProfileOption[] | null
  >(null);
  const [dolphinProfilesLoading, setDolphinProfilesLoading] = useState(false);
  const [dolphinProfilesError, setDolphinProfilesError] = useState<
    string | null
  >(null);

  const loadDolphinProfiles = useCallback(async () => {
    if (!allowed) return;
    setDolphinProfilesError(null);
    setDolphinProfilesLoading(true);
    try {
      const res = await authFetch("/api/dolphin/list-profiles");
      const json = (await res.json().catch(() => null)) as
        | { ok: true; profiles: DolphinProfileOption[] }
        | { ok: false; reason: string }
        | null;
      if (!res.ok || !json?.ok) {
        setDolphinProfiles(null);
        setDolphinProfilesError(
          json && "reason" in json
            ? json.reason
            : t("dolphinOpenProfileListLoadError"),
        );
        return;
      }
      setDolphinProfiles(json.profiles);
    } catch {
      setDolphinProfiles(null);
      setDolphinProfilesError(t("dolphinOpenProfileListLoadError"));
    } finally {
      setDolphinProfilesLoading(false);
    }
  }, [allowed, t]);

  useEffect(() => {
    void loadDolphinProfiles();
  }, [loadDolphinProfiles]);

  const headingClass =
    variant === "embedded"
      ? "text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50"
      : "text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50";
  const topSpacing = variant === "embedded" ? "mt-0" : "mt-8";

  return (
    <>
      {variant === "embedded" && !preplyLessonChatsLayout ? (
        <h2 className={headingClass}>{t("dolphinOpenProfilePageTitle")}</h2>
      ) : variant === "page" ? (
        <h1 className={headingClass}>{t("dolphinOpenProfilePageTitle")}</h1>
      ) : null}

      {!user ? (
        preplyLessonChatsLayout ? (
          <div className="mx-auto w-full max-w-7xl">
            <h1
              id="preply-chats-main-heading"
              className="text-center text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50"
            >
              {t("preplyChats")}
            </h1>
            <p className="mt-4 text-center text-sm text-zinc-600 dark:text-zinc-400">
              {t("dolphinOpenProfileSignInHint")}
            </p>
          </div>
        ) : (
          <p className={`${topSpacing} text-sm text-zinc-600 dark:text-zinc-400`}>
            {t("dolphinOpenProfileSignInHint")}
          </p>
        )
      ) : !userHasPreplyFeatureAccess(user.username) ? (
        preplyLessonChatsLayout ? (
          <div className="mx-auto w-full max-w-7xl">
            <h1
              id="preply-chats-main-heading"
              className="text-center text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50"
            >
              {t("preplyChats")}
            </h1>
            <p className="mt-4 text-center text-sm text-zinc-600 dark:text-zinc-400">
              {t("dolphinOpenProfileForbiddenHint")}
            </p>
          </div>
        ) : (
          <p className={`${topSpacing} text-sm text-zinc-600 dark:text-zinc-400`}>
            {t("dolphinOpenProfileForbiddenHint")}
          </p>
        )
      ) : (
        <div
          className={`${
            preplyLessonChatsLayout
              ? "mx-auto mt-0 w-full max-w-7xl space-y-10"
              : variant === "embedded"
                ? "mt-6 space-y-10"
                : "mt-8 space-y-10"
          }`}
        >
          {preplyLessonChatsLayout ? (
            <h1
              id="preply-chats-main-heading"
              className="text-center text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50"
            >
              {t("preplyChats")}
            </h1>
          ) : null}
          <DolphinOpenProfilePairPanel
            keys={
              preplyLessonChatsLayout
                ? dolphinProfilePanelKeys("lesson-a")
                : DOLPHIN_OPEN_PROFILE_LEGACY_KEYS
            }
            idPrefix={preplyLessonChatsLayout ? "preply-lesson-a" : "dolphin-open-a"}
            allowed={allowed}
            panelTitle={t("dolphinOpenProfilePairSlot1")}
            alwaysLessonChatTabs={preplyLessonChatsLayout}
            scheduleSlotOffsetMs={0}
            dolphinProfiles={dolphinProfiles}
            dolphinProfilesLoading={dolphinProfilesLoading}
            dolphinProfilesError={dolphinProfilesError}
          />
        </div>
      )}
    </>
  );
}
