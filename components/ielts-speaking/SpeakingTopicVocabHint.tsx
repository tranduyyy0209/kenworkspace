"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, Lightbulb, Loader2 } from "lucide-react";
import type { SpeakingPart } from "@/lib/ielts-speaking-feedback";
import type { TranslationKey } from "@/lib/i18n";
import type { VocabItem } from "@/lib/ielts-speaking-storage";
import { pickLocalized } from "@/lib/speaking-part2-guide";
import {
  inferSpeakingTopicVocab,
  isCustomSpeakingTopicId,
  readCachedTopicVocab,
  writeCachedTopicVocab,
  type InferredTopicVocab,
  type ReferenceVocabWord,
} from "@/lib/speaking-topic-vocab";

type Props = {
  /** Fetch AI topic vocab (otherwise cached/static only). */
  aiEnabled?: boolean;
  part: SpeakingPart;
  questionId: string;
  questionText: string;
  topicId?: string;
  locale: "en" | "vi";
  t: (key: TranslationKey) => string;
};

function toIdeas(items: VocabItem[]): ReferenceVocabWord[] {
  return items.slice(0, 8).map((item) => ({
    word: item.word,
    note: item.explanation
      ? { en: item.explanation, vi: item.explanation }
      : undefined,
  }));
}

function groupVocabItems(
  items: ReferenceVocabWord[],
  t: (key: TranslationKey) => string,
): Array<{ label: string; items: ReferenceVocabWord[] }> {
  const mental: ReferenceVocabWord[] = [];
  const health: ReferenceVocabWord[] = [];
  const lifestyle: ReferenceVocabWord[] = [];

  for (const item of items) {
    const hay = `${item.word} ${item.note?.en ?? ""}`.toLowerCase();
    if (/stress|mood|mental|mind|anxiety|relax|well-being|wellbeing/.test(hay)) {
      mental.push(item);
    } else if (/health|fit|shape|weight|exercise|workout|diet|gym|sport/.test(hay)) {
      health.push(item);
    } else {
      lifestyle.push(item);
    }
  }

  const groups: Array<{ label: string; items: ReferenceVocabWord[] }> = [];
  if (health.length) groups.push({ label: t("speakingGuideVocabGroupHealth"), items: health });
  if (lifestyle.length) groups.push({ label: t("speakingGuideVocabGroupLifestyle"), items: lifestyle });
  if (mental.length) groups.push({ label: t("speakingGuideVocabGroupMental"), items: mental });
  return groups;
}

function WordList({
  items,
  locale,
}: {
  items: ReferenceVocabWord[];
  locale: "en" | "vi";
}) {
  if (items.length === 0) {
    return null;
  }
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <li
          key={item.word}
          className="inline-flex items-center rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-xs text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
          title={item.note ? pickLocalized(item.note, locale) : undefined}
        >
          <span>{item.word}</span>
        </li>
      ))}
    </ul>
  );
}

export function SpeakingTopicVocabHint({
  aiEnabled = false,
  part,
  questionId,
  questionText,
  topicId,
  locale,
  t,
}: Props) {
  const [open, setOpen] = useState(true);
  const [loading, setLoading] = useState(false);
  const [vocab, setVocab] = useState<InferredTopicVocab | null>(null);

  const staticVocab = useMemo(
    () => inferSpeakingTopicVocab(questionText, part, locale),
    [questionText, part, locale],
  );

  const display = vocab ?? staticVocab;

  const ideaGroups = useMemo(() => {
    if (!display?.ideas.length) return [];
    const grouped = groupVocabItems(display.ideas, t);
    return grouped.length
      ? grouped
      : [{ label: t("speakingGuideIdeasLabel"), items: display.ideas }];
  }, [display?.ideas, t]);

  const loadVocab = useCallback(async () => {
    const cached = readCachedTopicVocab(questionId);
    if (cached && cached.categoryId !== "general") {
      setVocab(cached);
      return;
    }
    // AI topic vocab only after the user asks for AI help (saves tokens).
    if (!aiEnabled) return;

    setLoading(true);
    try {
      let customIdeas: ReferenceVocabWord[] = [];
      if (topicId && isCustomSpeakingTopicId(topicId)) {
        const res = await fetch(
          `/api/ielts/topics/${encodeURIComponent(topicId)}/vocab`,
        );
        if (res.ok) {
          const items = (await res.json()) as VocabItem[];
          customIdeas = toIdeas(items);
        }
      }

      const res = await fetch("/api/ielts-speaking/missions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(20_000),
        body: JSON.stringify({
          action: "topic_vocab",
          part,
          questionText,
          locale,
        }),
      });
      const data = (await res.json()) as {
        topicLabel?: string;
        ideas?: ReferenceVocabWord[];
        reasons?: ReferenceVocabWord[];
      };

      const next: InferredTopicVocab = {
        categoryId: customIdeas.length ? "custom_topic" : "ai",
        topicLabel:
          data.topicLabel ??
          (customIdeas.length
            ? t("speakingGuideVocabCustomTopic")
            : staticVocab.topicLabel),
        ideas:
          customIdeas.length > 0
            ? customIdeas
            : (data.ideas?.length ? data.ideas : staticVocab.ideas),
        reasons: data.reasons?.length ? data.reasons : staticVocab.reasons,
        confidence: 0.9,
      };

      setVocab(next);
      writeCachedTopicVocab(questionId, next);
    } catch {
      setVocab(staticVocab.categoryId === "general" ? null : staticVocab);
    } finally {
      setLoading(false);
    }
  }, [aiEnabled, questionId, topicId, part, questionText, locale, staticVocab, t]);

  useEffect(() => {
    setVocab(null);
    void loadVocab();
  }, [loadVocab]);

  if (!display?.ideas.length && !display?.reasons.length && !loading) {
    return null;
  }

  return (
    <div className="mb-1 mt-3 shrink-0">
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex w-full items-start gap-2.5 border-l-[3px] border-l-amber-400 px-3 py-2.5 text-left pl-[calc(0.75rem-3px)] dark:border-l-amber-600"
          aria-expanded={open}
        >
          <Lightbulb
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
            aria-hidden
          />
          <span className="min-w-0 flex-1 text-sm font-medium leading-snug text-zinc-800 dark:text-zinc-100">
            {t("speakingGuideAnswerIdeasHint").replace(
              "{topic}",
              display?.topicLabel ?? staticVocab.topicLabel,
            )}
          </span>
          {loading ? (
            <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-zinc-400" />
          ) : (
            <ChevronDown
              className={`mt-0.5 h-4 w-4 shrink-0 text-zinc-400 transition ${open ? "rotate-180" : ""}`}
              aria-hidden
            />
          )}
        </button>
        {open && display ? (
          <div className="space-y-3 border-t border-zinc-100 px-3 pb-3 pt-2 dark:border-zinc-800">
            <p className="text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
              {t("speakingGuideAnswerIdeasBody")}
            </p>
            {(ideaGroups).map((group) => (
              <div key={group.label}>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                  {group.label}
                </p>
                <WordList items={group.items} locale={locale} />
              </div>
            ))}
            {display.reasons.length > 0 ? (
              <div>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                  {t("speakingGuideReasonsLabel")}
                </p>
                <WordList items={display.reasons} locale={locale} />
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
