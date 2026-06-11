"use client";

import { useCallback, useEffect, useState } from "react";
import { BookLesson1Panel } from "@/components/dolphin/book-lesson-1-panel";
import { PreplySectionTabs } from "@/components/dolphin/preply-section-tabs";
import type { DolphinProfileOption } from "@/components/dolphin/dolphin-profile-id-select";
import { authFetch, useAuth } from "@/lib/auth-context";
import { useI18n } from "@/components/i18n-provider";

export default function DolphinBulkCreatePage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const [dolphinProfiles, setDolphinProfiles] = useState<DolphinProfileOption[] | null>(null);
  const [profilesLoading, setProfilesLoading] = useState(false);
  const [profilesError, setProfilesError] = useState<string | null>(null);

  const loadProfiles = useCallback(async () => {
    if (!user) return;
    setProfilesLoading(true);
    setProfilesError(null);
    try {
      const res = await authFetch("/api/dolphin/list-profiles");
      const json = (await res.json().catch(() => null)) as
        | { ok: true; profiles: DolphinProfileOption[] }
        | { ok: false; reason?: string }
        | null;
      if (json?.ok) {
        setDolphinProfiles(json.profiles);
        if (json.profiles.length === 0) {
          setProfilesError("No Dolphin profiles found.");
        }
      } else {
        setDolphinProfiles([]);
        setProfilesError(
          json && "reason" in json && json.reason
            ? json.reason
            : "Could not load Dolphin profiles.",
        );
      }
    } catch {
      setDolphinProfiles([]);
      setProfilesError("Could not load Dolphin profiles.");
    } finally {
      setProfilesLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadProfiles();
  }, [loadProfiles]);

  return (
    <section className="mx-auto w-full max-w-6xl rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-700 dark:bg-zinc-900 md:p-5">
      <PreplySectionTabs />
      <h1 className="sr-only">{t("dolphin")}</h1>
      <BookLesson1Panel
        dolphinProfiles={dolphinProfiles}
        profilesLoading={profilesLoading}
        profilesError={profilesError}
        onRetryProfiles={() => void loadProfiles()}
      />
    </section>
  );
}
