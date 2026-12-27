import { Lightbulb } from "lucide-react";
import type { SpeakingPart } from "@/lib/ielts-speaking-feedback";
import type { TranslationKey } from "@/lib/i18n";
import { pickLocalized } from "@/lib/speaking-part2-guide";
import { inferSpeakingTopicVocab } from "@/lib/speaking-topic-vocab";
import { camTopicWords } from "@/lib/speaking-topic-vocab/cam-words";

/** "What to say": words for the topic of the question, with their meaning. */
export function SpeakingWordHints({
  part,
  questionId,
  questionText,
  locale,
  t,
}: {
  part: SpeakingPart;
  questionId: string;
  questionText: string;
  locale: "en" | "vi";
  t: (key: TranslationKey) => string;
}) {
  const cam = camTopicWords(questionId);
  const { topicLabel, words } = cam
    ? { topicLabel: pickLocalized(cam.label, locale), words: cam.words }
    : inferSpeakingTopicVocab(questionText, part, locale);
  return (
    <section className="shrink-0 rounded-2xl border border-amber-200/80 bg-amber-50/50 px-4 py-3 dark:border-amber-900/40 dark:bg-amber-950/15">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-zinc-100">
        <Lightbulb className="h-4 w-4 shrink-0 text-amber-500" aria-hidden />
        {t("speakingGuideAnswerIdeasHint").replace("{topic}", topicLabel)}
      </h3>
      <ul className="-mx-1 mt-1.5 grid max-h-44 grid-cols-2 gap-2 overflow-y-auto p-1 sm:grid-cols-4">
        {words.map((w) => (
          <li
            key={w.word}
            className="rounded-xl bg-white px-3 py-2 shadow-sm ring-1 ring-zinc-200/70 dark:bg-zinc-900 dark:ring-zinc-700/70"
          >
            <p className="text-sm font-semibold leading-snug text-zinc-900 dark:text-zinc-50">{w.word}</p>
            {w.note ? (
              <p className="mt-0.5 text-xs leading-snug text-zinc-500 dark:text-zinc-400">
                {pickLocalized(w.note, locale).trim()}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
