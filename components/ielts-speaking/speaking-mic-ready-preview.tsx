"use client";

import { Part2CueCardDisplay } from "@/components/ielts-speaking/part2-cue-card";
import type { TranslationKey } from "@/lib/i18n";

type Props = {
  partLabel: string;
  partBadgeClass: string;
  questionText: string;
  isPart2Cue: boolean;
  examinerReadyLabel: string;
  t: (key: TranslationKey) => string;
};

/** Question preview shown at mic step 3 — before exam starts. */
export function SpeakingMicReadyPreview({
  partLabel,
  partBadgeClass,
  questionText,
  isPart2Cue,
  examinerReadyLabel,
  t,
}: Props) {
  return (
    <div className="w-full border-b border-zinc-200/90 pb-6 text-center dark:border-zinc-700/80">
      <span
        className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.16em] ${partBadgeClass}`}
      >
        {partLabel}
      </span>

      {isPart2Cue ? (
        <div className="mx-auto mt-4 max-w-xl text-left">
          <Part2CueCardDisplay
            text={questionText}
            t={t}
            questionClassName="text-lg font-semibold leading-snug text-zinc-900 dark:text-zinc-50"
            className="text-sm"
          />
        </div>
      ) : (
        <p className="mx-auto mt-4 max-w-xl text-xl font-semibold leading-snug tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-2xl">
          {questionText}
        </p>
      )}

      <p className="mx-auto mt-4 max-w-md text-sm text-zinc-500 dark:text-zinc-400">
        {examinerReadyLabel}
      </p>
    </div>
  );
}
