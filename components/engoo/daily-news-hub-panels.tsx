"use client";

import dynamic from "next/dynamic";
import { HomeSkeleton } from "@/components/engoo/engoo-daily-news-home";
import type { GuardianHubInitialBySection } from "@/lib/guardian-list-fetch";
import type { EngooListApiResponse } from "@/lib/engoo-types";
import type { RssItem } from "@/app/api/rss/route";

const EngooDailyNewsHomeInner = dynamic(
  () =>
    import("@/components/engoo/engoo-daily-news-home").then(
      (m) => m.EngooDailyNewsHomeInner,
    ),
  { loading: () => <HomeSkeleton layout="featured" /> },
);

const GuardianDailyNewsPanel = dynamic(
  () =>
    import("@/components/engoo/guardian-daily-news-panel").then(
      (m) => m.GuardianDailyNewsPanel,
    ),
  { loading: () => <HomeSkeleton layout="category" /> },
);

const HBRDailyNewsPanel = dynamic(
  () =>
    import("@/components/engoo/hbr-daily-news-panel").then(
      (m) => m.HBRDailyNewsPanel,
    ),
  { loading: () => <HomeSkeleton layout="category" /> },
);

const KindleExportHistoryPanel = dynamic(
  () =>
    import("@/components/engoo/kindle-export-history-panel").then(
      (m) => m.KindleExportHistoryPanel,
    ),
  { loading: () => <HomeSkeleton layout="category" /> },
);

export function DailyNewsEngooPanel({
  initialData,
}: {
  initialData?: EngooListApiResponse | null;
}) {
  return <EngooDailyNewsHomeInner initialData={initialData} />;
}

export function DailyNewsGuardianPanel({
  initialBySection,
}: {
  initialBySection?: GuardianHubInitialBySection | null;
}) {
  return <GuardianDailyNewsPanel initialBySection={initialBySection} />;
}

export function DailyNewsHbrPanel({
  initialItems,
}: {
  initialItems?: RssItem[] | null;
}) {
  return <HBRDailyNewsPanel initialItems={initialItems} />;
}

export function DailyNewsExportsPanel() {
  return <KindleExportHistoryPanel />;
}
