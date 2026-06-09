"use client";

import {
  formatPart2CueCardText,
  parsePart2Cue,
} from "@/lib/ielts-speaking-exam-segments";
import type { TranslationKey } from "@/lib/i18n";

export function Part2CueCardDisplay({
  text,
  className,
  questionClassName,
  t,
}: {
  text: string;
  className?: string;
  questionClassName?: string;
  t?: (key: TranslationKey) => string;
}) {
  const cue = parsePart2Cue(text);
  const youShouldSay = t?.("speakingPart2YouShouldSay") ?? "You should say:";

  return (
    <div className={className}>
      <p className={questionClassName ?? "font-medium"}>{cue.question}</p>
      {cue.points.length > 0 ? (
        <>
          <p className="mt-3 text-sm italic text-zinc-600 dark:text-zinc-400">
            {youShouldSay}
          </p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-zinc-700 dark:text-zinc-300">
            {cue.points.map((point, i) => (
              <li key={i} className="break-words">
                {point}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

/** Highlightable plain text for segments that need a single string child. */
export function part2CueCardPlainText(text: string): string {
  return formatPart2CueCardText(parsePart2Cue(text));
}
