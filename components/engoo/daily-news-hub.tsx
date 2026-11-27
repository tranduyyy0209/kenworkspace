"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { HomeSkeleton } from "@/components/engoo/engoo-daily-news-home";
import {
  DailyNewsEngooPanel,
  DailyNewsExportsPanel,
  DailyNewsGuardianPanel,
} from "@/components/engoo/daily-news-hub-panels";
import { parseDailyNewsHubSrc } from "@/lib/daily-news-hub-src";
import type { GuardianHubInitialBySection } from "@/lib/guardian-list-fetch";
import type { EngooListApiResponse } from "@/lib/engoo-types";

type DailyNewsHubProps = {
  guardianHubInitialBySection?: GuardianHubInitialBySection | null;
  engooInitial?: EngooListApiResponse | null;
};

function DailyNewsHubInner({
  guardianHubInitialBySection,
  engooInitial,
}: DailyNewsHubProps) {
  const searchParams = useSearchParams();
  const hubSrc = parseDailyNewsHubSrc(searchParams.get("src"));
  const isExports = hubSrc === "exports";
  const isGuardian = hubSrc === "guardian";

  return (
    <div className="w-full">
      {isExports ? (
        <DailyNewsExportsPanel />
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
