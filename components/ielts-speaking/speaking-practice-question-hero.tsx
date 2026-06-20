"use client";

import { Part2CueCardDisplay } from "@/components/ielts-speaking/part2-cue-card";
import type { TranslationKey } from "@/lib/i18n";

type Props = {
  partLabel: string;
  partBadgeClass: string;
  questionText: string;
  isPart2Cue: boolean;
  t: (key: TranslationKey) => string;
};

export function SpeakingPracticeQuestionHero({
  partLabel,
  partBadgeClass,
  questionText,
  isPart2Cue,
  t,
}: Props) {
  return (
    <div className="shrink-0 border-b border-zinc-200/90 bg-zinc-50/40 px-4 py-4 text-center dark:border-zinc-700/80 dark:bg-zinc-900/30 sm:px-6">
      <span
        className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.16em] ${partBadgeClass}`}
      >
        {partLabel}
      </span>
      {isPart2Cue ? (
        <div className="mx-auto mt-3 max-w-2xl text-left">
          <Part2CueCardDisplay
            text={questionText}
            t={t}
            questionClassName="text-lg font-semibold leading-snug text-zinc-900 dark:text-zinc-50 sm:text-xl"
            className="text-sm"
          />
        </div>
      ) : (
        <h2 className="mx-auto mt-3 max-w-2xl text-xl font-semibold leading-snug tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-2xl">
          {questionText}
        </h2>
      )}
    </div>
  );
}
