"use client";

import { useState } from "react";
import { CheckCircle2, Circle, RotateCcw, Sparkles } from "lucide-react";
import type { CustomDiaryPrompt } from "@/lib/diary-custom-prompt";
import { DIARY_TOOLBAR_BTN, DIARY_TOOLBAR_ICON_BTN } from "@/lib/diary-toolbar";
import type { TranslationKey } from "@/lib/i18n";

type Props = {
  prompt: CustomDiaryPrompt | null;
  busy: boolean;
  usedVocab: ReadonlySet<string>;
  onGenerate: (topic: string) => void;
  onReset: () => void;
  onToggleQuestion: (id: string) => void;
  compact?: boolean;
  t: (key: TranslationKey) => string;
};

export function DiaryCustomPromptPanel({
  prompt,
  busy,
  usedVocab,
  onGenerate,
  onReset,
  onToggleQuestion,
  compact = false,
  t,
}: Props) {
  const [topic, setTopic] = useState("");

  const submit = () => {
    const trimmed = topic.trim();
    if (!trimmed || busy) return;
    onGenerate(trimmed);
    setTopic("");
  };

  if (!prompt) {
    return (
      <div className="flex w-full min-w-0 flex-nowrap items-center gap-1.5">
        <Sparkles
          className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
          aria-hidden
        />
        <input
          type="text"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
          }}
          disabled={busy}
          placeholder={t("notesDiaryCustomPlaceholder")}
          className="h-7 min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-2 text-xs text-zinc-800 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none disabled:opacity-60 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
        />
        <button
          type="button"
          onClick={submit}
          disabled={busy || !topic.trim()}
          className={`${DIARY_TOOLBAR_BTN} bg-zinc-900 text-white hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900`}
        >
          {busy ? t("notesDiaryCustomGenerating") : t("notesDiaryCustomGenerate")}
        </button>
      </div>
    );
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-1.5">
      <div className="flex items-start gap-1.5">
        <Sparkles
          className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
          aria-hidden
        />
        <p
          className={`min-w-0 flex-1 whitespace-pre-wrap leading-relaxed text-zinc-900 dark:text-zinc-100 ${
            compact ? "text-sm" : "text-sm font-medium"
          }`}
        >
          {prompt.topic}
        </p>
        <button
          type="button"
          onClick={onReset}
          title={t("notesDiaryCustomNewTopic")}
          className={`${DIARY_TOOLBAR_ICON_BTN} border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200`}
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden />
          <span className="sr-only">{t("notesDiaryCustomNewTopic")}</span>
        </button>
      </div>
      <ul className="flex flex-col gap-0.5 pl-[1.375rem]">
        {prompt.questions.map((q) => (
          <li key={q.id}>
            <button
              type="button"
              onClick={() => onToggleQuestion(q.id)}
              title={t("notesDiaryCustomToggleHint")}
              className={`flex w-full items-start gap-1.5 rounded px-1 py-0.5 -mx-1 text-left text-xs leading-snug transition-colors hover:bg-black/5 dark:hover:bg-white/5 ${
                q.answered
                  ? "text-zinc-400 line-through dark:text-zinc-600"
                  : "text-zinc-700 dark:text-zinc-300"
              }`}
            >
              {q.answered ? (
                <CheckCircle2
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500"
                  aria-hidden
                />
              ) : (
                <Circle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-300 dark:text-zinc-600"
                  aria-hidden
                />
              )}
              <span>{q.question}</span>
            </button>
          </li>
        ))}
      </ul>
      {prompt.vocab.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1 pl-[1.375rem]">
          {prompt.vocab.map((word) => {
            const used = usedVocab.has(word);
            return (
              <span
                key={word}
                className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-px text-[10px] font-medium transition-colors ${
                  used
                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-100"
                    : "bg-amber-100/80 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100"
                }`}
              >
                {used ? (
                  <CheckCircle2 className="h-2.5 w-2.5 shrink-0" aria-hidden />
                ) : null}
                {word}
              </span>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
