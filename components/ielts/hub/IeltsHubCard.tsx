"use client";

import Link from "next/link";
import { memo, useState } from "react";
import type { IeltsHubCard } from "@/lib/ielts-hub-types";
import { ieltsHubCoverGradient } from "@/lib/ielts-hub-cover";
import { coverHostAllowed } from "@/lib/ielts-hub-cover-images";
import { useI18n } from "@/components/i18n-provider";

/** Same card for all four skills: photo, one title, and a small line on section cards. */
export const IeltsHubCardView = memo(function IeltsHubCardView({
  card,
}: {
  card: IeltsHubCard;
}) {
  const { t } = useI18n();
  const [coverFailed, setCoverFailed] = useState(false);
  const showCover =
    !coverFailed && card.coverUrl && coverHostAllowed(card.coverUrl);

  const isSection = card.kind === "section";
  const name =
    card.kind === "full"
      ? card.testLabel
      : isSection && card.questionStart != null && card.questionEnd != null
        ? t("ieltsHubQuestionsRange")
            .replace("{from}", String(card.questionStart))
            .replace("{to}", String(card.questionEnd))
        : card.title;
  const detail = !isSection
    ? null
    : card.skill === "writing"
      ? card.part === 1
        ? card.writingTask1TypeLabel
        : card.writingTask2TopicLabel
      : card.skill === "speaking"
        ? null
        : [card.questionTypes[0], card.partLabel].filter(Boolean).join(" · ");

  return (
    <Link
      href={card.href}
      className="group flex h-full flex-col overflow-hidden rounded-xl border-2 border-zinc-200 bg-white shadow-sm transition hover:border-zinc-300 hover:shadow-md dark:border-zinc-700 dark:bg-zinc-900 dark:hover:border-zinc-600"
    >
      <div
        className={`relative aspect-[5/3] overflow-hidden bg-gradient-to-br ${ieltsHubCoverGradient(card.id)}`}
      >
        {showCover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={card.coverUrl}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]"
            onError={() => setCoverFailed(true)}
          />
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-0.5 p-2.5">
        <h3 className="line-clamp-2 text-xs font-semibold leading-snug text-zinc-900 dark:text-zinc-100">
          {card.tag} · {name}
        </h3>
        {detail ? (
          <p className="line-clamp-1 text-[11px] text-zinc-500 dark:text-zinc-400">
            {detail}
          </p>
        ) : null}
      </div>
    </Link>
  );
});
