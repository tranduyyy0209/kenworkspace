"use client";

import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/components/i18n-provider";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";
import {
  DolphinOpenProfilePairPanel,
  DOLPHIN_OPEN_PROFILE_LEGACY_KEYS,
  dolphinProfilePanelKeys,
} from "@/components/dolphin/dolphin-open-profile-pair-panel";

export function DolphinOpenProfileView() {
  const { t } = useI18n();
  const { user } = useAuth();
  const allowed = Boolean(user) && userHasPreplyFeatureAccess(user?.username);

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
        {t("dolphinOpenProfilePageTitle")}
      </h1>

      {!user ? (
        <p className="mt-8 text-sm text-zinc-600 dark:text-zinc-400">
          {t("dolphinOpenProfileSignInHint")}
        </p>
      ) : !userHasPreplyFeatureAccess(user.username) ? (
        <p className="mt-8 text-sm text-zinc-600 dark:text-zinc-400">
          {t("dolphinOpenProfileForbiddenHint")}
        </p>
      ) : (
        <div className="mt-8 space-y-10">
          <DolphinOpenProfilePairPanel
            keys={DOLPHIN_OPEN_PROFILE_LEGACY_KEYS}
            idPrefix="dolphin-open-a"
            allowed={allowed}
            panelTitle={t("dolphinOpenProfilePairSlot1")}
          />
          <DolphinOpenProfilePairPanel
            keys={dolphinProfilePanelKeys("p2")}
            idPrefix="dolphin-open-b"
            allowed={allowed}
            panelTitle={t("dolphinOpenProfilePairSlot2")}
          />
        </div>
      )}
    </>
  );
}
