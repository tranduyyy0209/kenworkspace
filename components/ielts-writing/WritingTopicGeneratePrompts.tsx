"use client";

import { useCallback, useRef, useState } from "react";
import { authFetch } from "@/lib/auth-context";
import { Loader2, RefreshCw, Sparkles } from "lucide-react";
import type { TranslationKey } from "@/lib/i18n";
import { addWritingPromptsBulk } from "@/lib/writing-custom-storage";
import type { GeneratedWritingPrompt } from "@/lib/writing-topic-generate-api";

type Props = {
  topicId: string;
  topicName: string;
  locale: "en" | "vi";
  promptCount: number;
  t: (key: TranslationKey) => string;
  onAdded: () => void | Promise<void>;
};

export function WritingTopicGeneratePrompts({
  topicId,
  topicName,
  locale,
  promptCount,
  t,
  onAdded,
}: Props) {
  const [phase, setPhase] = useState<"idle" | "loading" | "saving" | "done" | "error">(
    promptCount > 0 ? "done" : "idle",
  );
  const [error, setError] = useState<string | null>(null);

  const runAutoFetch = useCallback(async () => {
    if (!topicName.trim()) return;
    setPhase("loading");
    setError(null);
    try {
      const res = await authFetch("/api/ielts-writing/topic-generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "prompts",
          topicName,
          locale,
        }),
      });
      const data = (await res.json()) as {
        prompts?: GeneratedWritingPrompt[];
        error?: string;
      };
      if (!res.ok || !data.prompts?.length) {
        throw new Error(data.error ?? "Failed");
      }

      setPhase("saving");
      await addWritingPromptsBulk(
        topicId,
        data.prompts.map((p) => ({
          task: p.task,
          promptText: p.promptText,
          imageUrl: p.imageUrl ?? null,
        })),
      );
      setPhase("done");
      await onAdded();
    } catch {
      setPhase("error");
      setError(t("writingTopicAutoFetchError"));
    }
  }, [locale, onAdded, t, topicId, topicName]);

  if (phase === "done" && promptCount > 0) {
    return null;
  }

  const loading = phase === "loading" || phase === "saving";
  const statusText =
    phase === "saving"
      ? t("writingTopicAutoFetchSaving")
      : t("writingTopicAutoFetchLoading");

  return (
    <div className="mb-4 rounded-xl border border-sky-200/80 bg-sky-50/60 p-4 dark:border-sky-500/25 dark:bg-sky-950/30">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-900 dark:text-sky-100">
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            {loading ? statusText : t("writingTopicAutoFetchTitle")}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-sky-800/80 dark:text-sky-200/80">
            {t("writingTopicAutoFetchHint")}
          </p>
          {error ? (
            <p className="mt-2 text-xs text-red-600 dark:text-red-400">{error}</p>
          ) : null}
        </div>

        {!loading ? (
          <button
            type="button"
            onClick={() => void runAutoFetch()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-sky-300/80 bg-white px-3 py-1.5 text-xs font-semibold text-sky-900 hover:bg-sky-50 dark:border-sky-500/40 dark:bg-zinc-900 dark:text-sky-100"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t("writingTopicAutoFetchRegenerate")}
          </button>
        ) : null}
      </div>
    </div>
  );
}
