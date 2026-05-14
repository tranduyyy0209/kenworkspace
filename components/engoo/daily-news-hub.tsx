"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { NewsKindleBasketProvider } from "@/components/news-kindle-basket-provider";
import { EngooDailyNewsHomeInner, HomeSkeleton } from "@/components/engoo/engoo-daily-news-home";
import { GuardianDailyNewsPanel } from "@/components/engoo/guardian-daily-news-panel";
import { HBRDailyNewsPanel } from "@/components/engoo/hbr-daily-news-panel";
import { KindleExportHistoryPanel } from "@/components/engoo/kindle-export-history-panel";
import { parseDailyNewsHubSrc } from "@/lib/daily-news-hub-src";
import type { GuardianHubInitialBySection } from "@/lib/guardian-list-fetch";
import type { EngooListApiResponse } from "@/lib/engoo-types";
import type { RssItem } from "@/app/api/rss/route";

type DailyNewsHubProps = {
  guardianHubInitialBySection?: GuardianHubInitialBySection | null;
  engooInitial?: EngooListApiResponse | null;
  hbrInitial?: RssItem[] | null;
};

function DailyNewsHubInner({
  guardianHubInitialBySection,
  engooInitial,
  hbrInitial,
}: DailyNewsHubProps) {
  const searchParams = useSearchParams();
  const hubSrc = parseDailyNewsHubSrc(searchParams.get("src"));
  const isExports = hubSrc === "exports";
  const isHBR = hubSrc === "hbr";
  const isGuardian = hubSrc === "guardian";

  return (
    <div className="w-full">
      {isExports ? (
        <KindleExportHistoryPanel />
      ) : isHBR ? (
        <HBRDailyNewsPanel initialItems={hbrInitial} />
      ) : isGuardian ? (
        <GuardianDailyNewsPanel initialBySection={guardianHubInitialBySection} />
      ) : (
        <EngooDailyNewsHomeInner initialData={engooInitial} />
      )}
    </div>
  );
}

export function DailyNewsHub(props: DailyNewsHubProps) {
  return (
    <NewsKindleBasketProvider>
      <Suspense fallback={<HomeSkeleton layout="featured" />}>
        <DailyNewsHubInner {...props} />
      </Suspense>
    </NewsKindleBasketProvider>
  );
}
