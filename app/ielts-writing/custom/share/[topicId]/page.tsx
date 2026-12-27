"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useI18n } from "@/components/i18n-provider";
import { IeltsPracticePageShell } from "@/components/ielts/IeltsPracticePageShell";
import { WritingFeedbackPanel } from "@/components/ielts/WritingFeedbackPanel";
import { parseStoredWritingFeedback } from "@/lib/ielts-writing-feedback-parse";
import { writingCustomPracticePath } from "@/lib/custom-writing-ids";

export default function WritingCustomSharePage() {
  const { t } = useI18n();
  const params = useParams<{ topicId: string }>();
  const topicId = params.topicId ?? "";
  const [title, setTitle] = useState("");
  const [prompts, setPrompts] = useState<
    { task: number; prompt_text: string; image_url: string | null }[]
  >([]);
  const [progress, setProgress] = useState<{
    task1Html: string;
    task2Html: string;
    feedback: unknown;
    username: string | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);

  useEffect(() => {
    if (!topicId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    void fetch(
      `/api/writing/custom-share?topicId=${encodeURIComponent(topicId)}`,
    )
      .then(async (res) => {
        if (res.status === 403) {
          if (!cancelled) setForbidden(true);
          return;
        }
        const json = await res.json();
        if (!cancelled && res.ok) {
          setTitle(json.title ?? "");
          setPrompts(json.prompts ?? []);
          setProgress(json.progress ?? null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [topicId]);

  if (loading) {
    return (
      <IeltsPracticePageShell className="py-12 text-center text-sm text-zinc-500">
        {t("loading")}
      </IeltsPracticePageShell>
    );
  }

  if (forbidden) {
    return (
      <IeltsPracticePageShell className="py-12 text-center text-sm">
        {t("speakingShareNotPublic")}
      </IeltsPracticePageShell>
    );
  }

  const task1Prompt = prompts.find((p) => p.task === 1);
  const task2Prompt = prompts.find((p) => p.task === 2);
  const fb =
    progress?.feedback && typeof progress.feedback === "object"
      ? (progress.feedback as { task1?: unknown; task2?: unknown })
      : {};
  const task1Fb = parseStoredWritingFeedback(fb.task1);
  const task2Fb = parseStoredWritingFeedback(fb.task2);

  return (
    <IeltsPracticePageShell>
      <h1 className="text-2xl font-semibold">{title}</h1>
      {progress?.username ? (
        <p className="mt-1 text-sm text-zinc-500">@{progress.username}</p>
      ) : null}
      <Link
        href={writingCustomPracticePath(topicId)}
        className="mt-3 inline-block text-sm font-medium text-sky-700 underline"
      >
        {t("writingCustomOpenPractice")}
      </Link>

      <div className="prose prose-zinc mt-8 max-w-none dark:prose-invert">
        <h2>{t("writingTask1")}</h2>
        {task1Prompt ? (
          <p className="whitespace-pre-line">{task1Prompt.prompt_text}</p>
        ) : null}
        {progress?.task1Html ? (
          <div
            className="rounded-xl border p-4"
            dangerouslySetInnerHTML={{ __html: progress.task1Html }}
          />
        ) : null}
        {task1Fb ? (
          <WritingFeedbackPanel task={1} feedback={task1Fb} t={t} />
        ) : null}

        <h2 className="mt-10">{t("writingTask2")}</h2>
        {task2Prompt ? (
          <p className="whitespace-pre-line">{task2Prompt.prompt_text}</p>
        ) : null}
        {progress?.task2Html ? (
          <div
            className="rounded-xl border p-4"
            dangerouslySetInnerHTML={{ __html: progress.task2Html }}
          />
        ) : null}
        {task2Fb ? (
          <WritingFeedbackPanel task={2} feedback={task2Fb} t={t} />
        ) : null}
      </div>
    </IeltsPracticePageShell>
  );
}
