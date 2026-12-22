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
import { parseDailyNewsHubSrc } from "@/lib/daily-news-hub-src";

export const metadata: Metadata = {
  title: "Daily News",
  description:
    "Engoo-style Daily News plus Guardian headlines — read structured lessons and start an AI tutor call with full context.",
};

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
  const isGuardian = hubSrc === "guardian";
  const isExports = hubSrc === "exports";
  const isBongda = hubSrc === "bongda" || hubSrc === "vnexpress";

  const hubParams = new URLSearchParams();
  if (params.gtab) hubParams.set("gtab", params.gtab);
  if (params.gsection) hubParams.set("gsection", params.gsection);
  const guardianHubSection = parseGuardianHubSectionParam(hubParams);

  return (
    <Suspense
      fallback={
        <HomeSkeleton
          layout={isGuardian || isExports || isBongda ? "category" : "featured"}
        />
      }
    >
      <NewsHubWithData
        isGuardian={isGuardian}
        loadEngoo={!isGuardian && !isExports && !isBongda}
        guardianHubSection={guardianHubSection}
      />
    </Suspense>
  );
}

/**
 * Fetches the first list inside the Suspense boundary, so the page shell and
 * skeleton reach the browser at once instead of waiting for Engoo / the
 * Guardian (this await used to sit above the Suspense and hold the whole page).
 */
async function NewsHubWithData({
  isGuardian,
  loadEngoo,
  guardianHubSection,
}: {
  isGuardian: boolean;
  loadEngoo: boolean;
  guardianHubSection: ReturnType<typeof parseGuardianHubSectionParam>;
}) {
  let guardianHubInitialBySection: GuardianHubInitialBySection | null = null;
  let engooInitial: EngooListApiResponse | null = null;

  if (isGuardian) {
    guardianHubInitialBySection = {};
    const sectionItems = await fetchGuardianListItems(
      guardianHubSection,
      30,
    ).catch(() => null);
    if (sectionItems?.length) {
      guardianHubInitialBySection[guardianHubSection] = sectionItems;
    }
  } else if (loadEngoo) {
    engooInitial = await fetchEngooDefaultItems(18).catch(() => null);
  }

  return (
    <DailyNewsHub
      guardianHubInitialBySection={guardianHubInitialBySection}
      engooInitial={engooInitial}
    />
  );
}
