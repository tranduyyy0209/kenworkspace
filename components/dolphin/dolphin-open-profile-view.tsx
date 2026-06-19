"use client";

import { useCallback, useEffect, useState } from "react";
import { authFetch, useAuth } from "@/lib/auth-context";
import { useI18n } from "@/components/i18n-provider";
import type { DolphinProfileOption } from "@/components/dolphin/dolphin-profile-id-select";
import type { BulkRunState } from "@/components/dolphin/bulk-create-form";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";
import {
  DolphinOpenProfilePairPanel,
  DOLPHIN_OPEN_PROFILE_LEGACY_KEYS,
  dolphinProfilePanelKeys,
} from "@/components/dolphin/dolphin-open-profile-pair-panel";

export function DolphinOpenProfileView({
  variant = "page",
  preplyLessonChatsLayout = false,
  showLessonChatsHeading = true,
  subject,
  lessonStartInput,
  tutorProfileId,
  studentProfileId,
  studentCatalogSendInput,
  studentSendInput,
  dolphinProfiles: dolphinProfilesProp,
  flat = false,
  bulkRunState,
}: {
  /** `embedded`: smaller heading when stacked under another page (e.g. Preply lesson chats). */
  variant?: "page" | "embedded";
  /** One tutor/student pair + always open lesson tab then Messages (Preply lesson chats page). */
  preplyLessonChatsLayout?: boolean;
  /** When false, omit the “Preply lesson chats” heading (e.g. embedded under Dolphin). */
  showLessonChatsHeading?: boolean;
  /** When set, hides the subject dropdown in the panel and uses this value instead. */
  subject?: string;
  /** When set, hides the lesson start field in the panel and uses this value instead. */
  lessonStartInput?: string;
  /** When set, hides the tutor profile row in the panel and uses this Dolphin profile ID. */
  tutorProfileId?: string;
  /** When set, hides the student row in the panel and forces this student profile ID. */
  studentProfileId?: string;
  /** When set, forces the catalog send datetime (student). */
  studentCatalogSendInput?: string;
  /** When set, forces the student reply datetime. */
  studentSendInput?: string;
  /** Pre-loaded Dolphin profile list; skips internal loading when provided. */
  dolphinProfiles?: DolphinProfileOption[] | null;
  /** Render without card/section wrapper (for embedding directly inside a form). */
  flat?: boolean;
  /** When provided, Start profile button will first run bulk create then schedule. */
  bulkRunState?: BulkRunState | null;
}) {
  const { t } = useI18n();
  const { user } = useAuth();
  const allowed = Boolean(user) && userHasPreplyFeatureAccess(user?.username);

  const [dolphinProfilesInternal, setDolphinProfilesInternal] = useState<
    DolphinProfileOption[] | null
  >(null);
  const [dolphinProfilesLoading, setDolphinProfilesLoading] = useState(false);
  const [dolphinProfilesError, setDolphinProfilesError] = useState<
    string | null
  >(null);

  // Use externally provided profiles when available; skip internal fetch.
  const dolphinProfiles = dolphinProfilesProp ?? dolphinProfilesInternal;

  const loadDolphinProfiles = useCallback(async () => {
    if (!allowed || dolphinProfilesProp !== undefined) return;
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
        | { ok: false; reason: string }
        | null;
      if (!res.ok || !json?.ok) {
        setDolphinProfilesInternal(null);
        setDolphinProfilesError(
          json && "reason" in json
            ? json.reason
            : t("dolphinOpenProfileListLoadError"),
        );
        return;
      }
      setDolphinProfilesInternal(json.profiles);
    } catch (e) {
      setDolphinProfilesInternal(null);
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
  }, [allowed, dolphinProfilesProp, t]);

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
      {variant === "embedded" && !preplyLessonChatsLayout && !flat ? (
        <h2 className={headingClass}>{t("dolphinOpenProfilePageTitle")}</h2>
      ) : variant === "page" ? (
        <h1 className={headingClass}>{t("dolphinOpenProfilePageTitle")}</h1>
      ) : null}

      {!user ? (
        preplyLessonChatsLayout && showLessonChatsHeading ? (
          <div className="mx-auto w-full max-w-2xl">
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
        preplyLessonChatsLayout && showLessonChatsHeading ? (
          <div className="mx-auto w-full max-w-2xl">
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
              ? "flex w-full flex-col gap-8"
              : flat
                ? "space-y-4"
                : variant === "embedded"
                  ? "mt-6 space-y-10"
                  : "mt-8 space-y-10"
          }`}
        >
          {preplyLessonChatsLayout && showLessonChatsHeading ? (
            <h1
              id="preply-chats-main-heading"
              className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50"
            >
              {t("preplyChats")}
            </h1>
          ) : null}
          {preplyLessonChatsLayout ? (
            <>
              <DolphinOpenProfilePairPanel
                keys={dolphinProfilePanelKeys("lesson-a")}
                idPrefix="preply-lesson-a"
                allowed={allowed}
                panelTitle={t("dolphinOpenProfilePairSlot1")}
                alwaysLessonChatTabs
                scheduleSlotOffsetMs={0}
                dolphinProfiles={dolphinProfiles}
                dolphinProfilesLoading={dolphinProfilesLoading}
                dolphinProfilesError={dolphinProfilesError}
                onRetryDolphinProfiles={loadDolphinProfiles}
                forcedSubject={subject}
                forcedLessonStart={lessonStartInput}
                forcedTutorProfileId={tutorProfileId}
                forcedStudentProfileId={studentProfileId}
                forcedStudentCatalogSendInput={studentCatalogSendInput}
                forcedStudentSendInput={studentSendInput}
                hideTitle={!!tutorProfileId || flat}
                flat={flat}
                embeddedLessonLayout={
                  variant === "embedded" && !showLessonChatsHeading
                }
                bulkRunState={bulkRunState}
              />
              <DolphinOpenProfilePairPanel
                keys={dolphinProfilePanelKeys("lesson-b")}
                idPrefix="preply-lesson-b"
                allowed={allowed}
                panelTitle={t("dolphinOpenProfilePairSlot2")}
                alwaysLessonChatTabs
                scheduleSlotOffsetMs={2 * 60 * 60 * 1000}
                dolphinProfiles={dolphinProfiles}
                dolphinProfilesLoading={dolphinProfilesLoading}
                dolphinProfilesError={dolphinProfilesError}
                onRetryDolphinProfiles={loadDolphinProfiles}
                hideTitle={flat}
                flat={flat}
                embeddedLessonLayout={
                  variant === "embedded" && !showLessonChatsHeading
                }
              />
              <DolphinOpenProfilePairPanel
                keys={dolphinProfilePanelKeys("lesson-c")}
                idPrefix="preply-lesson-c"
                allowed={allowed}
                panelTitle={t("dolphinOpenProfilePairSlot3")}
                alwaysLessonChatTabs
                scheduleSlotOffsetMs={4 * 60 * 60 * 1000}
                dolphinProfiles={dolphinProfiles}
                dolphinProfilesLoading={dolphinProfilesLoading}
                dolphinProfilesError={dolphinProfilesError}
                onRetryDolphinProfiles={loadDolphinProfiles}
                hideTitle={flat}
                flat={flat}
                embeddedLessonLayout={
                  variant === "embedded" && !showLessonChatsHeading
                }
              />
            </>
          ) : (
            <>
              <DolphinOpenProfilePairPanel
                keys={DOLPHIN_OPEN_PROFILE_LEGACY_KEYS}
                idPrefix="dolphin-open-a"
                allowed={allowed}
                panelTitle={t("dolphinOpenProfilePairSlot1")}
                alwaysLessonChatTabs={false}
                scheduleSlotOffsetMs={0}
                dolphinProfiles={dolphinProfiles}
                dolphinProfilesLoading={dolphinProfilesLoading}
                dolphinProfilesError={dolphinProfilesError}
                onRetryDolphinProfiles={loadDolphinProfiles}
                forcedSubject={subject}
                forcedLessonStart={lessonStartInput}
                forcedTutorProfileId={tutorProfileId}
                forcedStudentProfileId={studentProfileId}
                forcedStudentCatalogSendInput={studentCatalogSendInput}
                forcedStudentSendInput={studentSendInput}
                hideTitle={!!tutorProfileId || flat}
                flat={flat}
                bulkRunState={bulkRunState}
              />
              <DolphinOpenProfilePairPanel
                keys={dolphinProfilePanelKeys("p2")}
                idPrefix="dolphin-open-b"
                allowed={allowed}
                panelTitle={t("dolphinOpenProfilePairSlot2")}
                alwaysLessonChatTabs={false}
                scheduleSlotOffsetMs={0}
                dolphinProfiles={dolphinProfiles}
                dolphinProfilesLoading={dolphinProfilesLoading}
                dolphinProfilesError={dolphinProfilesError}
                onRetryDolphinProfiles={loadDolphinProfiles}
                hideTitle={flat}
                flat={flat}
              />
            </>
          )}
        </div>
      )}
    </>
  );
}
