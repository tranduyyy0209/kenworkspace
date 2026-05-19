"use client";

import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/components/i18n-provider";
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
          />
          <DolphinOpenProfilePairPanel
            keys={
              preplyLessonChatsLayout
                ? dolphinProfilePanelKeys("lesson-b")
                : dolphinProfilePanelKeys("p2")
            }
            idPrefix={preplyLessonChatsLayout ? "preply-lesson-b" : "dolphin-open-b"}
            allowed={allowed}
            panelTitle={t("dolphinOpenProfilePairSlot2")}
            alwaysLessonChatTabs={preplyLessonChatsLayout}
            scheduleSlotOffsetMs={
              preplyLessonChatsLayout ? 2 * 60 * 60 * 1000 : 0
            }
          />
        </div>
      )}
    </>
  );
}
