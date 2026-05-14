import type { Metadata } from "next";
import { Suspense } from "react";
import { DailyNewsHub } from "@/components/engoo/daily-news-hub";
import { HomeSkeleton } from "@/components/engoo/engoo-daily-news-home";
import {
  fetchGuardianListItems,
  parseGuardianHubSectionParam,
  type GuardianHubInitialBySection,
} from "@/lib/guardian-list-fetch";
import { fetchEngooDefaultItems } from "@/lib/engoo-list-fetch";
import type { EngooListApiResponse } from "@/lib/engoo-types";
import type { RssItem } from "@/app/api/rss/route";
import { getHbrTabItems } from "@/lib/hbr-scrape";
import { parseDailyNewsHubSrc } from "@/lib/daily-news-hub-src";

export const metadata: Metadata = {
  title: "Daily News",
  description:
    "Engoo-style Daily News plus Guardian and Harvard Business Review headlines — read structured lessons and start an AI tutor call with full context.",
};

async function fetchHbrInitial(): Promise<RssItem[] | null> {
  try {
    const { items } = await getHbrTabItems("topics");
    return items.length > 0 ? items : null;
  } catch {
    return null;
  }
}

export default async function NewsIndexPage({
  searchParams,
}: {
  searchParams: Promise<{
    src?: string;
    gsection?: string;
    gtab?: string;
  }>;
}) {
  const params = await searchParams;
  const hubSrc = parseDailyNewsHubSrc(params.src);
  const isHBR = hubSrc === "hbr";
  const isGuardian = hubSrc === "guardian";
  const isExports = hubSrc === "exports";

  const hubParams = new URLSearchParams();
  if (params.gtab) hubParams.set("gtab", params.gtab);
  if (params.gsection) hubParams.set("gsection", params.gsection);
  const guardianHubSection = parseGuardianHubSectionParam(hubParams);

  let guardianHubInitialBySection: GuardianHubInitialBySection | null = null;
  let engooInitial: EngooListApiResponse | null = null;
  let hbrInitial: RssItem[] | null = null;

  if (isHBR) {
    hbrInitial = await fetchHbrInitial();
  } else if (isGuardian) {
    guardianHubInitialBySection = {};
    const world = await fetchGuardianListItems("world", 50).catch(() => null);
    if (world?.length) guardianHubInitialBySection.world = world;
    if (guardianHubSection !== "world") {
      const extra = await fetchGuardianListItems(
        guardianHubSection,
        50,
      ).catch(() => null);
      if (extra?.length) {
        guardianHubInitialBySection[guardianHubSection] = extra;
      }
    }
  } else if (!isExports) {
    engooInitial = await fetchEngooDefaultItems(30).catch(() => null);
  }

  return (
    <Suspense
      fallback={
        <HomeSkeleton
          layout={isHBR || isGuardian || isExports ? "category" : "featured"}
        />
      }
    >
      <DailyNewsHub
        guardianHubInitialBySection={guardianHubInitialBySection}
        engooInitial={engooInitial}
        hbrInitial={hbrInitial}
      />
    </Suspense>
  );
}
