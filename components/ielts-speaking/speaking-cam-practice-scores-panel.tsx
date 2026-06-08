"use client";

import { formatBandDisplay } from "@/lib/ielts-speaking-mock-score";
import type { CamPracticeScoreSummary } from "@/lib/speaking-cam-practice-scores";
import { useI18n } from "@/components/i18n-provider";
import { speakingPartAccent } from "@/components/ielts-speaking/speaking-part-accent";
import { SpeakingCriteriaBandTooltip } from "@/components/ielts-speaking/speaking-criteria-band-tooltip";

function PartScoreCard({
  part,
  label,
  score,
}: {
  part: "1" | "2" | "3";
  label: string;
  score: CamPracticeScoreSummary["parts"]["1"];
}) {
  const { t } = useI18n();
  const accent = speakingPartAccent(part);
  const hasScore = score.scoredCount > 0 && score.band != null;

  return (
    <div
      className={`rounded-xl border px-4 py-3 ${accent.card}`}
    >
      <p className="text-xs font-semibold uppercase tracking-wide opacity-80">
        {label}
      </p>
      <SpeakingCriteriaBandTooltip
        criteria={hasScore ? score.criteria : null}
        className="mt-1 inline-block"
      >
        <p className="font-mono text-2xl font-bold tabular-nums text-zinc-900 dark:text-zinc-50">
          {hasScore ? formatBandDisplay(score.band) : "—"}
        </p>
      </SpeakingCriteriaBandTooltip>
      <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
        {t("speakingCamPracticePartProgress")
          .replace("{scored}", String(score.scoredCount))
          .replace("{total}", String(score.totalCount))}
      </p>
    </div>
  );
}

export function SpeakingCamPracticeScoresPanel({
  scores,
}: {
  scores: CamPracticeScoreSummary | null;
}) {
  const { t } = useI18n();

  if (!scores || scores.scoredCount === 0) return null;

  return (
    <section className="mb-4 rounded-2xl border border-sky-200/80 bg-gradient-to-b from-sky-50/90 to-white p-4 shadow-sm dark:border-sky-900/50 dark:from-sky-950/35 dark:to-zinc-900 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {t("speakingCamPracticeScoresTitle")}
          </p>
          <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
            {scores.allScored
              ? t("speakingCamPracticeScoresComplete")
              : t("speakingCamPracticeScoresProgress")
                  .replace("{n}", String(scores.scoredCount))
                  .replace("{total}", String(scores.totalCount))}
          </p>
        </div>
        {scores.allScored && scores.overallBand != null ? (
          <div className="rounded-xl border border-emerald-200/90 bg-emerald-50/90 px-4 py-3 text-center dark:border-emerald-900/50 dark:bg-emerald-950/35">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800/90 dark:text-emerald-200/90">
              {t("speakingCamPracticeOverallBand")}
            </p>
            <SpeakingCriteriaBandTooltip
              criteria={scores.criteriaOverall}
              className="mt-0.5 inline-block"
            >
              <p className="font-mono text-3xl font-bold tabular-nums text-emerald-950 dark:text-emerald-50">
                {formatBandDisplay(scores.overallBand)}
              </p>
            </SpeakingCriteriaBandTooltip>
          </div>
        ) : null}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <PartScoreCard
          part="1"
          label={t("speakingPart1")}
          score={scores.parts["1"]}
        />
        <PartScoreCard
          part="2"
          label={t("speakingPart2CueCard")}
          score={scores.parts["2"]}
        />
        <PartScoreCard
          part="3"
          label={t("speakingPart3")}
          score={scores.parts["3"]}
        />
      </div>
    </section>
  );
}
