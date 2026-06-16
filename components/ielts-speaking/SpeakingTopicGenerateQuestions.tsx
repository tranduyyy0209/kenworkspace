"use client";

import { useMemo, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import type { SpeakingPart } from "@/lib/ielts-speaking-feedback";
import type { TranslationKey } from "@/lib/i18n";
import { addQuestionsBulk } from "@/lib/ielts-speaking-storage";
import type { GeneratedTopicQuestion } from "@/lib/speaking-topic-generate-api";
import { parsePart2Cue } from "@/lib/ielts-speaking-exam-segments";

type Props = {
  topicId: string;
  topicName: string;
  locale: "en" | "vi";
  t: (key: TranslationKey) => string;
  onAdded: () => void | Promise<void>;
};

function questionKey(q: GeneratedTopicQuestion, index: number): string {
  return `${q.part}-${index}-${q.text.slice(0, 40)}`;
}

function partLabel(part: SpeakingPart, t: (key: TranslationKey) => string): string {
  if (part === "1") return t("speakingPart1");
  if (part === "2") return t("speakingPart2CueCard");
  return t("speakingPart3");
}

function QuestionPreview({
  question,
  t,
}: {
  question: GeneratedTopicQuestion;
  t: (key: TranslationKey) => string;
}) {
  if (question.part === "2") {
    const cue = parsePart2Cue(question.text);
    return (
      <div className="text-sm leading-relaxed text-zinc-800 dark:text-zinc-100">
        <p className="font-medium">{cue.question}</p>
        {cue.points.length > 0 ? (
          <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-xs text-zinc-600 dark:text-zinc-400">
            {cue.points.map((point, i) => (
              <li key={i}>{point}</li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  }
  return (
    <p className="text-sm leading-relaxed text-zinc-800 dark:text-zinc-100">
      {question.text}
    </p>
  );
}

export function SpeakingTopicGenerateQuestions({
  topicId,
  topicName,
  locale,
  t,
  onAdded,
}: Props) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generated, setGenerated] = useState<GeneratedTopicQuestion[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const grouped = useMemo(() => {
    const parts: SpeakingPart[] = ["1", "2", "3"];
    return parts.map((part) => ({
      part,
      items: generated
        .map((q, index) => ({ q, index, key: questionKey(q, index) }))
        .filter(({ q }) => q.part === part),
    }));
  }, [generated]);

  async function handleGenerate() {
    setLoading(true);
    setError(null);
    setOpen(true);
    try {
      const res = await fetch("/api/ielts-speaking/topic-generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "questions",
          topicName,
          locale,
        }),
      });
      const data = (await res.json()) as {
        questions?: GeneratedTopicQuestion[];
        error?: string;
      };
      if (!res.ok || !data.questions?.length) {
        throw new Error(data.error ?? "Failed");
      }
      setGenerated(data.questions);
      setSelected(
        new Set(data.questions.map((q, i) => questionKey(q, i))),
      );
    } catch {
      setError(t("speakingTopicGenerateQuestionsError"));
      setGenerated([]);
      setSelected(new Set());
    } finally {
      setLoading(false);
    }
  }

  function toggleOne(key: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function togglePart(part: SpeakingPart, keys: string[]) {
    setSelected((prev) => {
      const next = new Set(prev);
      const allOn = keys.every((k) => next.has(k));
      for (const k of keys) {
        if (allOn) next.delete(k);
        else next.add(k);
      }
      return next;
    });
  }

  async function handleAddSelected() {
    const picked = generated.filter((q, i) => selected.has(questionKey(q, i)));
    if (!picked.length) return;
    setSaving(true);
    setError(null);
    try {
      await addQuestionsBulk(topicId, picked);
      setOpen(false);
      setGenerated([]);
      setSelected(new Set());
      await onAdded();
    } catch {
      setError(t("speakingTopicGenerateQuestionsError"));
    } finally {
      setSaving(false);
    }
  }

  const selectedCount = selected.size;

  return (
    <div className="mb-4">
      <button
        type="button"
        onClick={() => void handleGenerate()}
        disabled={loading}
        className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-sm font-medium text-sky-900 hover:bg-sky-100 disabled:opacity-50 dark:border-sky-500/30 dark:bg-sky-950/40 dark:text-sky-100 dark:hover:bg-sky-950/60"
      >
        {loading ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Sparkles className="h-3.5 w-3.5" />
        )}
        {t("speakingTopicGenerateQuestions")}
      </button>

      {open ? (
        <div className="mt-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              {t("speakingTopicGenerateQuestionsTitle")}
            </p>
            {generated.length > 0 ? (
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                {t("speakingTopicGenerateSelected")
                  .replace("{n}", String(selectedCount))
                  .replace("{total}", String(generated.length))}
              </span>
            ) : null}
          </div>

          {loading ? (
            <p className="py-8 text-center text-xs text-zinc-500">
              {t("speakingTopicGenerateQuestionsLoading")}
            </p>
          ) : generated.length === 0 ? (
            <p className="py-4 text-center text-xs text-zinc-500">
              {error ?? t("speakingTopicGenerateQuestionsEmpty")}
            </p>
          ) : (
            <div className="max-h-[min(28rem,60vh)] space-y-4 overflow-y-auto pr-1">
              {grouped.map(({ part, items }) =>
                items.length === 0 ? null : (
                  <section key={part}>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                        {partLabel(part, t)}
                      </h3>
                      <button
                        type="button"
                        onClick={() =>
                          togglePart(
                            part,
                            items.map(({ key }) => key),
                          )
                        }
                        className="text-[11px] font-medium text-sky-700 hover:underline dark:text-sky-300"
                      >
                        {t("speakingTopicGenerateTogglePart")}
                      </button>
                    </div>
                    <ul className="space-y-2">
                      {items.map(({ q, key }) => {
                        const checked = selected.has(key);
                        return (
                          <li key={key}>
                            <label className="flex cursor-pointer gap-2.5 rounded-lg border border-zinc-200 bg-zinc-50/50 p-3 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950/40 dark:hover:bg-zinc-800/50">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleOne(key)}
                                className="mt-1 h-4 w-4 shrink-0 rounded border-zinc-300"
                              />
                              <div className="min-w-0 flex-1">
                                <QuestionPreview question={q} t={t} />
                              </div>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ),
              )}
            </div>
          )}

          {error && generated.length > 0 ? (
            <p className="mt-2 text-xs text-red-600 dark:text-red-400">{error}</p>
          ) : null}

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleAddSelected()}
              disabled={saving || selectedCount === 0}
              className="rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900"
            >
              {saving ? (
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {t("speakingTopicGenerateAdding")}
                </span>
              ) : (
                t("speakingTopicGenerateAddSelected")
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setGenerated([]);
                setSelected(new Set());
                setError(null);
              }}
              className="rounded-lg border border-zinc-200 px-3 py-1.5 text-sm dark:border-zinc-600"
            >
              {t("cancel")}
            </button>
            {!loading && generated.length > 0 ? (
              <button
                type="button"
                onClick={() => void handleGenerate()}
                className="rounded-lg border border-zinc-200 px-3 py-1.5 text-sm dark:border-zinc-600"
              >
                {t("speakingTopicGenerateRegenerate")}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
