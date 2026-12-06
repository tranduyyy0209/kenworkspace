"use client";

import { TranslatedNewsReader } from "@/components/articles/translated-news-reader";
import { bongdaClient } from "@/lib/bongda/client-cache";
import { dailyNewsHubHref } from "@/lib/daily-news-hub-src";

/** Counts toward the "Football" daily task (once per story per day). */
function countFootball(url: string) {
  import("@/components/daily-tasks/daily-tasks-auto-detect")
    .then(({ tryIncrementFootballReadCounter }) => tryIncrementFootballReadCounter(url))
    .catch(() => {});
}

export default function BongdaReadPage() {
  return (
    <TranslatedNewsReader
      client={bongdaClient}
      backHref={dailyNewsHubHref("bongda")}
      backLabel="Football"
      site="bongda.com.vn"
      onRead={countFootball}
    />
  );
}
