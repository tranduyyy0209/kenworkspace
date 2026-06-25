"use client";

import Link from "next/link";
import { memo, useMemo, useState } from "react";
import type { IeltsHubCard } from "@/lib/ielts-hub-types";
import {
  ieltsHubCoverGradient,
  ieltsHubCoverInitial,
  ieltsHubPartBadgeClass,
} from "@/lib/ielts-hub-cover";
import { ieltsHubCoverUrl } from "@/lib/ielts-hub-cover-images";
import {
  ieltsHubProgressBadgeClass,
  type IeltsHubCardProgress,
} from "@/lib/ielts-hub-card-progress";
import { formatHubProgressLabels } from "@/components/ielts/hub/ielts-hub-progress-labels";
import { useI18n } from "@/components/i18n-provider";
import { WritingHubCardProgressPanel } from "@/components/ielts/hub/WritingHubCardProgressPanel";
import {
  writingScoresForCard,
  type WritingHubCardProgress,
} from "@/lib/writing-hub-card-progress";
import { formatIeltsBand } from "@/lib/ielts-writing-feedback";
import {
  ieltsHubCardShellClass,
  ieltsHubCardStatusBarClass,
} from "@/lib/ielts-hub-card-shell-style";
import type { IeltsExamHubStatus } from "@/lib/ielts-exam-progress-shared";

function coverHostAllowed(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return (
      host === "engnovate.com" ||
      host === "upload.wikimedia.org" ||
      host === "suijm9clouobj.vcdn.cloud" ||
      host === "images.unsplash.com"
    );
  } catch {
    return false;
  }
}

function coverCandidates(card: IeltsHubCard): string[] {
  const urls: string[] = [];
  const add = (url: string | undefined) => {
    if (url && coverHostAllowed(url) && !urls.includes(url)) urls.push(url);
  };

  add(card.coverUrl);

  if (card.kind === "section" && card.skill === "writing") {
    return urls;
  }

  add(ieltsHubCoverUrl(card.id));

  if (card.kind === "section") {
    return urls;
  }

  if (card.kind === "full" && (card.skill === "reading" || card.skill === "listening")) {
    const parts = card.id.split("|");
    const setId = parts[1];
    const testId = parts[2];
    if (setId && testId) {
      add(ieltsHubCoverUrl(`${card.skill}-passage|${setId}|${testId}|p1`));
      add(ieltsHubCoverUrl(`${card.skill}-full|${setId}|${testId}`));
    }
  }

  if (card.kind === "passage" && card.part) {
    const parts = card.id.split("|");
    const setId = parts[1];
    const testId = parts[2];
    if (setId && testId) {
      add(
        ieltsHubCoverUrl(
          `${card.skill}-passage|${setId}|${testId}|p${card.part}`,
        ),
      );
    }
  }

  return urls;
}

function sectionCardTitle(
  card: IeltsHubCard,
  t: (key: "ieltsHubQuestionsRange") => string,
): string {
  if (
    card.kind === "section" &&
    card.questionStart != null &&
    card.questionEnd != null
  ) {
    return t("ieltsHubQuestionsRange")
      .replace("{from}", String(card.questionStart))
      .replace("{to}", String(card.questionEnd));
  }
  return card.title;
}

export const IeltsHubCardView = memo(function IeltsHubCardView({
  card,
  progress,
  writingProgress,
}: {
  card: IeltsHubCard;
  progress?: IeltsHubCardProgress | null;
  writingProgress?: WritingHubCardProgress | null;
}) {
  const { t } = useI18n();
  const candidates = useMemo(() => coverCandidates(card), [card]);
  const [candidateIndex, setCandidateIndex] = useState(0);

  const coverSeed = `${card.id}|${card.title}`;
  const gradient = ieltsHubCoverGradient(coverSeed);
  const initial = ieltsHubCoverInitial(
    card.kind === "full" ? card.testLabel : card.title,
  );

  const isWritingSection =
    card.skill === "writing" && card.kind === "section";
  const isWritingFull = card.skill === "writing" && card.kind === "full";

  const localizedSectionTitle = sectionCardTitle(card, t);

  const displayTitle =
    isWritingSection
      ? card.title
      : card.kind === "section"
        ? `${card.tag} · ${localizedSectionTitle}`
        : card.kind === "full"
          ? `${card.tag} · ${card.testLabel}`
          : card.skill === "listening"
            ? `${card.tag} · ${card.title}`
            : `${card.tag} · ${card.title}`;

  const bullets =
    isWritingSection
      ? []
      : card.kind === "section"
        ? card.skill === "writing"
          ? [card.title, card.partLabel, card.subtitle].filter(
              (v): v is string => Boolean(v),
            )
          : [card.questionTypes[0], card.subtitle, card.partLabel].filter(
              (v): v is string => Boolean(v),
            )
        : card.kind === "full" && card.passageTitles?.length
          ? card.passageTitles
          : card.skill === "writing" &&
              card.writingTask1TypeLabel &&
              !isWritingFull
            ? [card.writingTask1TypeLabel, card.writingTask2TopicLabel].filter(
                (v): v is string => Boolean(v),
              )
            : card.questionTypes;

  const writingScores = writingProgress
    ? writingScoresForCard(
        writingProgress,
        card.part === 1 ? 1 : card.part === 2 ? 2 : undefined,
      )
    : null;

  const cardStatus: IeltsExamHubStatus | null =
    progress?.status ?? writingProgress?.status ?? null;

  const progressLabels = progress
    ? formatHubProgressLabels(progress, t)
    : cardStatus && cardStatus !== "not_started" && writingProgress
      ? formatHubProgressLabels(
          {
            status: cardStatus,
            primary: writingScores
              ? `Band ${formatIeltsBand(writingScores.overall)}`
              : writingProgress.draftTasks > 0
                ? "Draft"
                : cardStatus === "done_strong"
                  ? "Completed"
                  : `${writingProgress.scoredTasks + writingProgress.draftTasks}/2`,
          },
          t,
        )
      : null;

  const shellClass = ieltsHubCardShellClass(cardStatus);
  const writingDetailShown =
    Boolean(writingProgress) &&
    !isWritingSection &&
    Boolean(writingProgress?.task1 || writingProgress?.task2);
  const showStatusBar =
    cardStatus != null &&
    cardStatus !== "not_started" &&
    Boolean(progressLabels) &&
    !writingDetailShown;

  const coverUrl =
    candidateIndex < candidates.length ? candidates[candidateIndex] : null;
  const showCover = Boolean(coverUrl);

  return (
    <Link
      href={card.href}
      className={`group flex h-full flex-col overflow-hidden rounded-xl border-2 shadow-sm transition hover:shadow-md ${shellClass}`}
    >
      <div className="relative aspect-[5/3] overflow-hidden bg-zinc-100 dark:bg-zinc-800">
        {showCover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={coverUrl}
            src={coverUrl!}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]"
            onError={() => setCandidateIndex((i) => i + 1)}
          />
        ) : (
          <>
            <div
              className={`absolute inset-0 bg-gradient-to-br ${gradient}`}
              aria-hidden
            />
            <div
              className="absolute inset-0 flex items-center justify-center text-5xl font-bold text-white/25 select-none"
              aria-hidden
            >
              {initial}
            </div>
          </>
        )}

        {card.part && card.partLabel ? (
          <span
            className={`absolute left-2 top-2 max-w-[calc(100%-4.5rem)] truncate rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide shadow-sm ring-1 ring-black/10 backdrop-blur-sm ${ieltsHubPartBadgeClass(card.part)}`}
          >
            {card.partLabel}
          </span>
        ) : card.kind === "full" ? (
          <span className="absolute left-2 top-2 max-w-[calc(100%-4.5rem)] truncate rounded bg-zinc-900/85 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white shadow-sm ring-1 ring-white/10 backdrop-blur-sm">
            {t("ieltsHubFullTest")}
          </span>
        ) : null}

        {progressLabels ? (
          <div
            className={`absolute right-2 top-2 rounded-md px-2 py-1 text-[11px] font-bold leading-tight shadow-md ring-1 ring-black/10 ${ieltsHubProgressBadgeClass(progress?.status ?? cardStatus!)}`}
          >
            <span className="block">{progressLabels.primary}</span>
            {progressLabels.secondary ? (
              <span className="block text-[9px] font-medium opacity-90">
                {progressLabels.secondary}
              </span>
            ) : null}
          </div>
        ) : writingScores ? (
          <div className="absolute right-2 top-2 rounded bg-emerald-600/95 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-sm">
            {t("ieltsHubOverallBand").replace(
              "{band}",
              formatIeltsBand(writingScores.overall),
            )}
          </div>
        ) : writingProgress?.draftTasks ? (
          <div className="absolute right-2 top-2 rounded bg-amber-500/95 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-sm">
            {t("ieltsHubProgressDraft")}
          </div>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col gap-1.5 p-2.5">
        {isWritingSection ? (
          <>
            <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-zinc-900 dark:text-zinc-100">
              {card.title}
            </h3>
            <p className="text-[10px] text-zinc-400 dark:text-zinc-500">
              {[
                card.part === 1
                  ? card.writingTask1TypeLabel
                  : card.writingTask2TopicLabel,
                card.tag,
                card.testLabel,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </>
        ) : isWritingFull ? (
          <>
            <p className="text-[10px] text-zinc-400 dark:text-zinc-500">
              {card.tag} · {card.testLabel}
            </p>
            {card.writingTask1TypeLabel ? (
              <p className="text-xs leading-snug text-zinc-700 dark:text-zinc-300">
                <span className="font-medium text-zinc-500 dark:text-zinc-400">
                  {t("writingTask1")}:
                </span>{" "}
                {card.writingTask1TypeLabel}
              </p>
            ) : null}
            {card.writingTask2TopicLabel ? (
              <p className="text-xs leading-snug text-zinc-700 dark:text-zinc-300">
                <span className="font-medium text-zinc-500 dark:text-zinc-400">
                  {t("writingTask2")}:
                </span>{" "}
                {card.writingTask2TopicLabel}
              </p>
            ) : null}
          </>
        ) : (
          <h3 className="line-clamp-2 text-xs font-semibold leading-snug text-zinc-900 dark:text-zinc-100">
            {displayTitle}
          </h3>
        )}
        {bullets.length > 0 ? (
          <ul className="mt-auto space-y-0.5 text-[11px] leading-tight text-zinc-500 dark:text-zinc-400">
            {bullets.slice(0, 3).map((item) => (
              <li key={item} className="flex gap-1.5">
                <span className="text-zinc-400" aria-hidden>
                  •
                </span>
                <span className="line-clamp-1">{item}</span>
              </li>
            ))}
            {bullets.length > 3 ? (
              <li className="text-zinc-400">
                {t("ieltsHubMoreCount").replace(
                  "{n}",
                  String(bullets.length - 3),
                )}
              </li>
            ) : null}
          </ul>
        ) : null}
        {writingProgress ? (
          <WritingHubCardProgressPanel
            progress={writingProgress}
            task={card.part === 1 ? 1 : card.part === 2 ? 2 : undefined}
            compact={isWritingSection}
          />
        ) : null}
        {showStatusBar && progressLabels ? (
          <div
            className={`mt-auto flex items-center justify-between gap-2 border-t px-2.5 py-1.5 ${ieltsHubCardStatusBarClass(cardStatus!)}`}
          >
            <span className="text-[11px] font-bold">{progressLabels.primary}</span>
            {progressLabels.secondary ? (
              <span className="text-[10px] font-semibold opacity-90">
                {progressLabels.secondary}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </Link>
  );
});
