"use client";

import { useCallback, useEffect, useState } from "react";
import { BulkCreateForm } from "@/components/dolphin/bulk-create-form";
import { PreplySectionTabs } from "@/components/dolphin/preply-section-tabs";
import type { DolphinProfileOption } from "@/components/dolphin/dolphin-profile-id-select";
import { authFetch, useAuth } from "@/lib/auth-context";

export default function DolphinBulkCreatePage() {
  const { user } = useAuth();
  const [dolphinProfiles, setDolphinProfiles] = useState<DolphinProfileOption[] | null>(null);

  const loadProfiles = useCallback(async () => {
    if (!user) return;
    try {
      const res = await authFetch("/api/dolphin/list-profiles");
      const json = (await res.json().catch(() => null)) as
        | { ok: true; profiles: DolphinProfileOption[] }
        | { ok: false }
        | null;
      if (json?.ok) setDolphinProfiles(json.profiles);
    } catch {
      /* ignore */
    }
  }, [user]);

  useEffect(() => {
    void loadProfiles();
  }, [loadProfiles]);

  return (
    <section className="mx-auto w-full max-w-6xl rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-700 dark:bg-zinc-900 md:p-5">
      <PreplySectionTabs />
      <h1 className="sr-only">Dolphin</h1>
      <div className="mx-auto w-full">
        <BulkCreateForm dolphinProfiles={dolphinProfiles} />
      </div>
    </section>
  );
}
