"use client";

import { TranslatedNewsReader } from "@/components/articles/translated-news-reader";
import { vnexpressClient } from "@/lib/vnexpress/client";
import { dailyNewsHubHref } from "@/lib/daily-news-hub-src";

/** Counts toward the "VnExpress" daily task (once per story per day). */
function countVnexpress(url: string) {
  import("@/components/daily-tasks/daily-tasks-auto-detect")
    .then(({ tryIncrementVnexpressReadCounter }) => tryIncrementVnexpressReadCounter(url))
    .catch(() => {});
}

export default function VnexpressReadPage() {
  return (
    <TranslatedNewsReader
      client={vnexpressClient}
      backHref={dailyNewsHubHref("vnexpress")}
      backLabel="VnExpress"
      site="vnexpress.net"
      onRead={countVnexpress}
    />
  );
}
