"use client";

import { PreplySectionTabs } from "@/components/dolphin/preply-section-tabs";
import { PreplyTimelinePanel } from "@/components/dolphin/preply-timeline-panel";
import { useI18n } from "@/components/i18n-provider";

export default function DolphinPreplyTimelinePage() {
  const { t } = useI18n();

  return (
    <section className="mx-auto w-full max-w-4xl rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-700 dark:bg-zinc-900 md:p-5">
      <PreplySectionTabs />
      <h1 className="sr-only">{t("preplyTimelineNav")}</h1>
      <PreplyTimelinePanel />
    </section>
  );
}
