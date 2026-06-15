"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, Copy, Globe, GlobeLock, Link2, Plus } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { useAuth } from "@/lib/auth-context";
import { IeltsPracticePageShell } from "@/components/ielts/IeltsPracticePageShell";
import {
  HighlightableSegment,
  HighlightsContext,
  WritingFeedbackPanel,
  WritingReviewButton,
} from "@/components/ielts";
import { useWritingFeedback } from "@/components/ielts/use-writing-feedback";
import { useIeltsSharedReviewSync } from "@/lib/use-ielts-shared-review-sync";
import {
  WRITING_CUSTOM_TEST_ID,
  writingCustomSetId,
  writingCustomSharePath,
} from "@/lib/custom-writing-ids";
import {
  addWritingPrompt,
  getWritingPrompts,
  getWritingTopics,
  updateWritingTopic,
  type WritingPrompt,
} from "@/lib/writing-custom-storage";
import { getWritingProgress, upsertWritingProgress } from "@/lib/writing-progress";
import {
  essayPlainTextFromHtml,
  minWordsForWritingFeedback,
  writingFeedbackWordCount,
} from "@/lib/ielts-writing-feedback";

const RichTextEditor = dynamic(
  () => import("@/components/RichTextEditor").then((m) => m.RichTextEditor),
  { ssr: false, loading: () => <div className="min-h-[200px] animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-800" /> },
);

function writingViewPath(username: string, topicId: string) {
  return `/ielts-writing/view/${encodeURIComponent(username)}/${encodeURIComponent(writingCustomSetId(topicId))}/${WRITING_CUSTOM_TEST_ID}`;
}

export default function WritingCustomTopicPage() {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const params = useParams<{ topicId: string }>();
  const topicId = params.topicId ?? "";
  const setId = writingCustomSetId(topicId);
  const testId = WRITING_CUSTOM_TEST_ID;

  const [topicName, setTopicName] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [prompts, setPrompts] = useState<WritingPrompt[]>([]);
  const [task1Html, setTask1Html] = useState("");
  const [task2Html, setTask2Html] = useState("");
  const [shareCopied, setShareCopied] = useState(false);
  const [newPromptTask, setNewPromptTask] = useState<1 | 2 | null>(null);
  const [newPromptText, setNewPromptText] = useState("");
  const skipAutosaveRef = useRef(true);
  const feedbackRef = useRef<{ task1?: unknown; task2?: unknown }>({});

  const { highlights, setHighlights } = useIeltsSharedReviewSync(
    "writing_custom",
    topicId,
    testId,
  );

  const {
    task1Feedback,
    task2Feedback,
    loadingTask,
    errorTask,
    requestFeedback,
    clearError,
  } = useWritingFeedback(locale);

  const task1Prompt = prompts.find((p) => p.task === 1);
  const task2Prompt = prompts.find((p) => p.task === 2);

  const task1Words = useMemo(() => writingFeedbackWordCount(task1Html), [task1Html]);
  const task2Words = useMemo(() => writingFeedbackWordCount(task2Html), [task2Html]);

  useEffect(() => {
    if (!topicId) return;
    void (async () => {
      const topics = await getWritingTopics().catch(() => []);
      const topic = topics.find((x) => x.id === topicId);
      if (topic) {
        setTopicName(topic.name);
        setIsPublic(topic.isPublic);
      }
      setPrompts(await getWritingPrompts(topicId).catch(() => []));
      const prog = await getWritingProgress(setId, testId);
      if (prog) {
        setTask1Html(prog.task1Html);
        setTask2Html(prog.task2Html);
        feedbackRef.current = prog.feedback ?? {};
      }
      skipAutosaveRef.current = false;
    })();
  }, [topicId, setId, testId]);

  useEffect(() => {
    if (task1Feedback?.feedback) {
      feedbackRef.current = {
        ...feedbackRef.current,
        task1: task1Feedback.feedback,
      };
    }
  }, [task1Feedback]);

  useEffect(() => {
    if (task2Feedback?.feedback) {
      feedbackRef.current = {
        ...feedbackRef.current,
        task2: task2Feedback.feedback,
      };
    }
  }, [task2Feedback]);

  useEffect(() => {
    if (!user || skipAutosaveRef.current) return;
    const timer = window.setTimeout(() => {
      void upsertWritingProgress({
        setId,
        testId,
        task1Html,
        task2Html,
        highlights,
        feedback: feedbackRef.current,
        isPublic,
      });
    }, 1400);
    return () => window.clearTimeout(timer);
  }, [user, setId, testId, task1Html, task2Html, highlights, isPublic]);

  const shareUrl =
    typeof window !== "undefined" && user?.username && isPublic
      ? `${window.location.origin}${writingViewPath(user.username, topicId)}`
      : typeof window !== "undefined" && isPublic
        ? `${window.location.origin}${writingCustomSharePath(topicId)}`
        : "";

  const copyShareLink = useCallback(() => {
    if (!shareUrl) return;
    void navigator.clipboard.writeText(shareUrl).then(() => {
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2000);
    });
  }, [shareUrl]);

  async function togglePublic() {
    const next = !isPublic;
    await updateWritingTopic(topicId, { isPublic: next });
    setIsPublic(next);
  }

  async function handleAddPrompt() {
    if (!newPromptTask || !newPromptText.trim()) return;
    await addWritingPrompt(topicId, newPromptTask, newPromptText.trim());
    setNewPromptText("");
    setNewPromptTask(null);
    setPrompts(await getWritingPrompts(topicId));
  }

  const highlightsValue = useMemo(
    () => ({
      highlights,
      addHighlight: () => {},
      removeHighlight: () => {},
      updateHighlightComment: () => {},
      onCommentClick: () => {},
    }),
    [highlights],
  );

  return (
    <IeltsPracticePageShell>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/ielts/writing"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-600 dark:text-zinc-400"
        >
          <ArrowLeft className="h-4 w-4" />
          {t("testList")}
        </Link>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void togglePublic()}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium"
          >
            {isPublic ? <Globe className="h-4 w-4" /> : <GlobeLock className="h-4 w-4" />}
            {isPublic ? t("speakingSharePublicOn") : t("speakingSharePublicOff")}
          </button>
          {shareUrl ? (
            <button
              type="button"
              onClick={copyShareLink}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-900 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-100"
            >
              <Link2 className="h-3.5 w-3.5" />
              {shareCopied ? t("writingShareLinkCopied") : t("writingTutorLink")}
            </button>
          ) : null}
        </div>
      </div>

      <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">
        {topicName || t("writingCustomTopicsTitle")}
      </h1>
      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
        {t("writingCustomPracticeHint")}
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setNewPromptTask(1);
            setNewPromptText("");
          }}
          className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold"
        >
          <Plus className="h-3.5 w-3.5" />
          {t("writingAddTask1Prompt")}
        </button>
        <button
          type="button"
          onClick={() => {
            setNewPromptTask(2);
            setNewPromptText("");
          }}
          className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold"
        >
          <Plus className="h-3.5 w-3.5" />
          {t("writingAddTask2Prompt")}
        </button>
      </div>

      {newPromptTask ? (
        <div className="mt-4 rounded-xl border p-4">
          <textarea
            value={newPromptText}
            onChange={(e) => setNewPromptText(e.target.value)}
            rows={4}
            className="w-full rounded-lg border px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-950"
            placeholder={t("writingPromptPlaceholder")}
          />
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => void handleAddPrompt()}
              className="rounded-lg bg-zinc-900 px-3 py-1.5 text-sm text-white dark:bg-zinc-100 dark:text-zinc-900"
            >
              {t("add")}
            </button>
            <button type="button" onClick={() => setNewPromptTask(null)} className="rounded-lg border px-3 py-1.5 text-sm">
              {t("cancel")}
            </button>
          </div>
        </div>
      ) : null}

      <HighlightsContext.Provider value={highlightsValue}>
        <div className="mt-8 space-y-10">
          <section>
            <h2 className="text-lg font-semibold">{t("writingTask1")}</h2>
            {task1Prompt ? (
              <p className="mt-2 whitespace-pre-line text-sm text-zinc-800 dark:text-zinc-100">
                <HighlightableSegment id="writing-custom-task1-prompt">
                  {task1Prompt.promptText}
                </HighlightableSegment>
              </p>
            ) : (
              <p className="mt-2 text-sm text-zinc-500">{t("writingNoPromptYet")}</p>
            )}
            {task1Prompt?.imageUrl ? (
              <div className="relative mt-3 aspect-video max-h-64 w-full">
                <Image src={task1Prompt.imageUrl} alt="" fill className="object-contain" unoptimized />
              </div>
            ) : null}
            <div className="mt-4">
              <RichTextEditor value={task1Html} onChange={setTask1Html} minHeightClassName="min-h-[200px]" />
            </div>
            <WritingReviewButton
              task={1}
              wordCount={task1Words}
              minWords={minWordsForWritingFeedback(1)}
              loading={loadingTask === 1}
              disabled={!task1Prompt}
              onClick={() => {
                clearError();
                void requestFeedback({
                  task: 1,
                  prompt: task1Prompt?.promptText ?? "",
                  imageUrl: task1Prompt?.imageUrl ?? null,
                  essayHtml: task1Html,
                });
              }}
              t={t}
            />
            {task1Feedback?.feedback ? (
              <WritingFeedbackPanel
                task={1}
                feedback={task1Feedback.feedback}
                imageFallback={task1Feedback.imageFallback}
                uniformBands={task1Feedback.uniformBands}
                t={t}
              />
            ) : null}
          </section>

          <section>
            <h2 className="text-lg font-semibold">{t("writingTask2")}</h2>
            {task2Prompt ? (
              <p className="mt-2 whitespace-pre-line text-sm">
                <HighlightableSegment id="writing-custom-task2-prompt">
                  {task2Prompt.promptText}
                </HighlightableSegment>
              </p>
            ) : (
              <p className="mt-2 text-sm text-zinc-500">{t("writingNoPromptYet")}</p>
            )}
            <div className="mt-4">
              <RichTextEditor value={task2Html} onChange={setTask2Html} minHeightClassName="min-h-[240px]" />
            </div>
            <WritingReviewButton
              task={2}
              wordCount={task2Words}
              minWords={minWordsForWritingFeedback(2)}
              loading={loadingTask === 2}
              disabled={!task2Prompt}
              onClick={() => {
                clearError();
                void requestFeedback({
                  task: 2,
                  prompt: task2Prompt?.promptText ?? "",
                  imageUrl: null,
                  essayHtml: task2Html,
                });
              }}
              t={t}
            />
            {task2Feedback?.feedback ? (
              <WritingFeedbackPanel
                task={2}
                feedback={task2Feedback.feedback}
                uniformBands={task2Feedback.uniformBands}
                t={t}
              />
            ) : null}
          </section>
        </div>
      </HighlightsContext.Provider>

      {errorTask ? (
        <p className="mt-4 text-sm text-rose-600 dark:text-rose-400" role="alert">
          {errorTask.message === "too_short"
            ? t("writingFeedbackErrorShort")
            : errorTask.message === "network"
              ? t("writingFeedbackErrorNetwork")
              : t("writingFeedbackErrorGeneric")}
        </p>
      ) : null}
    </IeltsPracticePageShell>
  );
}
