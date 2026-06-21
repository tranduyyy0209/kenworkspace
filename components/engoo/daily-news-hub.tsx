"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { HomeSkeleton } from "@/components/engoo/engoo-daily-news-home";
import {
  DailyNewsEngooPanel,
  DailyNewsExportsPanel,
  DailyNewsGuardianPanel,
  DailyNewsHbrPanel,
} from "@/components/engoo/daily-news-hub-panels";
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
        <DailyNewsExportsPanel />
      ) : isHBR ? (
        <DailyNewsHbrPanel initialItems={hbrInitial} />
      ) : isGuardian ? (
        <DailyNewsGuardianPanel initialBySection={guardianHubInitialBySection} />
      ) : (
        <DailyNewsEngooPanel initialData={engooInitial} />
      )}
    </div>
  );
}

export function DailyNewsHub(props: DailyNewsHubProps) {
  return (
    <Suspense fallback={<HomeSkeleton layout="featured" />}>
      <DailyNewsHubInner {...props} />
    </Suspense>
  );
}
