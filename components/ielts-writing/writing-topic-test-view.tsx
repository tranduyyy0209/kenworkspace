"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Globe,
  GlobeLock,
  Link2,
  Loader2,
  Trash2,
} from "lucide-react";
import {
  HighlightableSegment,
  WritingFeedbackPanel,
  WritingReviewButton,
} from "@/components/ielts";
import { useWritingFeedback } from "@/components/ielts/use-writing-feedback";
import { WritingTask1SplitLayout } from "@/components/ielts-writing/WritingTask1SplitLayout";
import { useAutoRenderTask1Diagrams } from "@/components/ielts-writing/use-auto-render-task1-diagrams";
import { WritingTask1GuidePanel } from "@/components/ielts-writing/WritingTask1GuidePanel";
import { WritingTask2GuideWorkspace } from "@/components/ielts-writing/WritingTask2GuideWorkspace";
import {
  WritingPracticeModeTabs,
  type WritingPracticeMode,
} from "@/components/ielts-writing/WritingPracticeModeTabs";
import { WritingTopicReviewLayer } from "@/components/ielts-writing/writing-topic-review-layer";
import { writingTaskAccent } from "@/lib/writing-task-accent";
import { buildWritingPromptPages } from "@/lib/custom-writing-topic";
import {
  writingCustomSetId,
  writingCustomSharePath,
  writingCustomTestIdForPrompt,
} from "@/lib/custom-writing-ids";
import {
  deleteWritingPrompt,
  getWritingPrompts,
  getWritingTopics,
  updateWritingTopic,
  type WritingPrompt,
} from "@/lib/writing-custom-storage";
import { getWritingProgress, upsertWritingProgress } from "@/lib/writing-progress";
import {
  minWordsForWritingFeedback,
  writingFeedbackWordCount,
  type WritingFeedbackResult,
} from "@/lib/ielts-writing-feedback";
import { parseStoredWritingFeedback } from "@/lib/ielts-writing-feedback-parse";
import {
  buildGenericTask1Guide,
  emptyGuideProgress,
  mergeGuideSentencesToHtml,
  parseGuideProgress,
  type WritingTask1GuideProgress,
} from "@/lib/writing-task1-guide";
import {
  emptyTask2GuideProgress,
  parseTask2GuideProgress,
  type WritingTask2GuideProgress,
} from "@/lib/writing-task2-guide";
import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/components/i18n-provider";

const RichTextEditor = dynamic(
  () => import("@/components/RichTextEditor").then((m) => m.RichTextEditor),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-[200px] animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-800" />
    ),
  },
);

const WritingSampleAnswersPanel = dynamic(
  () =>
    import("@/components/ielts-writing/WritingSampleAnswersPanel").then((m) => ({
      default: m.WritingSampleAnswersPanel,
    })),
  { ssr: false },
);

function writingViewPath(username: string, topicId: string) {
  return `/ielts-writing/view/${encodeURIComponent(username)}/${encodeURIComponent(writingCustomSetId(topicId))}/main`;
}

export function WritingTopicTestView({
  topicId,
  topicName: initialName,
}: {
  topicId: string;
  topicName: string;
}) {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const setId = writingCustomSetId(topicId);

  const [topicName, setTopicName] = useState(initialName);
  const [isPublic, setIsPublic] = useState(true);
  const [prompts, setPrompts] = useState<WritingPrompt[]>([]);
  const [promptPage, setPromptPage] = useState(0);
  const [essayHtml, setEssayHtml] = useState("");
  const [storedFeedback, setStoredFeedback] = useState<WritingFeedbackResult | null>(
    null,
  );
  const [shareCopied, setShareCopied] = useState(false);
  const [promptMode, setPromptMode] = useState<WritingPracticeMode>("free");
  const [guideMergedHint, setGuideMergedHint] = useState(false);
  const [guideProgress, setGuideProgress] = useState<WritingTask1GuideProgress>(
    () => emptyGuideProgress(9),
  );
  const [task2GuideProgress, setTask2GuideProgress] =
    useState<WritingTask2GuideProgress>(emptyTask2GuideProgress);
  const [currentImageUrl, setCurrentImageUrl] = useState<string | null>(null);
  const skipAutosaveRef = useRef(true);
  const feedbackRef = useRef<{ task1?: unknown; task2?: unknown }>({});
  const promptBodyRef = useRef<HTMLDivElement>(null);
  /** True once the user manually picks a tab for the current prompt — blocks the loader below from overriding it. */
  const userChangedModeRef = useRef(false);
  const lastLoadedPromptIdRef = useRef<string | null>(null);
  const handleModeChange = useCallback((mode: WritingPracticeMode) => {
    userChangedModeRef.current = true;
    setPromptMode(mode);
  }, []);

  const taskTitle = useCallback(
    (task: 1 | 2) => (task === 1 ? t("writingTask1") : t("writingTask2")),
    [t],
  );

  const promptPages = useMemo(
    () => buildWritingPromptPages(prompts, taskTitle),
    [prompts, taskTitle],
  );
  const totalPrompts = promptPages.length;
  const currentPrompt = useMemo(
    () =>
      totalPrompts > 0
        ? promptPages[Math.min(promptPage, totalPrompts - 1)]!
        : null,
    [promptPages, totalPrompts, promptPage],
  );

  const {
    task1Feedback,
    task2Feedback,
    loadingTask,
    errorTask,
    requestFeedback,
    clearError,
    clearTask1,
    clearTask2,
    hydrateTask1,
    hydrateTask2,
  } = useWritingFeedback(locale);

  const currentFeedback =
    currentPrompt?.task === 1 ? task1Feedback : task2Feedback;
  const wordCount = useMemo(() => writingFeedbackWordCount(essayHtml), [essayHtml]);

  const task1Guide = useMemo(() => {
    if (!currentPrompt || currentPrompt.task !== 1) return null;
    return buildGenericTask1Guide(currentPrompt.promptText);
  }, [currentPrompt]);

  const handleTask2EssayHtmlSync = useCallback((html: string) => {
    setEssayHtml(html);
  }, []);

  const handleMergeGuideToEssay = useCallback(() => {
    if (!task1Guide) return;
    setEssayHtml(
      mergeGuideSentencesToHtml(guideProgress.sentenceDrafts, task1Guide),
    );
    userChangedModeRef.current = true;
    setPromptMode("free");
    setGuideMergedHint(true);
    window.setTimeout(() => setGuideMergedHint(false), 4000);
  }, [task1Guide, guideProgress]);

  const refresh = useCallback(async () => {
    const topics = await getWritingTopics().catch(() => []);
    const topic = topics.find((x) => x.id === topicId);
    if (topic) {
      setTopicName(topic.name);
      setIsPublic(topic.isPublic);
    }
    setPrompts(await getWritingPrompts(topicId).catch(() => []));
  }, [topicId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useAutoRenderTask1Diagrams(
    topicId,
    prompts,
    locale === "vi" ? "vi" : "en",
    refresh,
  );

  useEffect(() => {
    setTopicName(initialName);
  }, [initialName]);

  useEffect(() => {
    if (promptPage >= totalPrompts && totalPrompts > 0) {
      setPromptPage(totalPrompts - 1);
    }
  }, [promptPage, totalPrompts]);

  useEffect(() => {
    promptBodyRef.current?.scrollTo({ top: 0 });
  }, [promptPage]);

  useEffect(() => {
    setGuideMergedHint(false);
  }, [currentPrompt?.promptId]);

  useEffect(() => {
    if (!currentPrompt) {
      setEssayHtml("");
      skipAutosaveRef.current = false;
      return;
    }
    // Only (re)hydrate from the server when actually navigating to a different prompt.
    // If this effect re-fires for the SAME prompt for any other reason, hydrating again
    // would clobber in-progress local edits with a stale server snapshot (autosave is
    // debounced, so the server copy can lag behind what's on screen).
    if (lastLoadedPromptIdRef.current === currentPrompt.promptId) {
      return;
    }
    lastLoadedPromptIdRef.current = currentPrompt.promptId;
    userChangedModeRef.current = false;

    let cancelled = false;
    skipAutosaveRef.current = true;
    clearTask1();
    clearTask2();
    clearError();
    feedbackRef.current = {};
    setStoredFeedback(null);

    // Set the diagram immediately so a parsing error below can never leave it stuck
    // on the loading placeholder.
    setCurrentImageUrl(currentPrompt.imageUrl);

    void getWritingProgress(setId, writingCustomTestIdForPrompt(currentPrompt.promptId))
      .then((prog) => {
        if (cancelled) return;
        const html =
          currentPrompt.task === 1 ? prog?.task1Html ?? "" : prog?.task2Html ?? "";
        setEssayHtml(html);
        feedbackRef.current = prog?.feedback ?? {};
        let saved: WritingFeedbackResult | null = null;
        try {
          saved = parseStoredWritingFeedback(
            currentPrompt.task === 1 ? prog?.feedback?.task1 : prog?.feedback?.task2,
          );
        } catch (err) {
          console.error("[writing] failed to parse stored feedback", err);
        }
        setStoredFeedback(saved);
        if (currentPrompt.task === 1 && saved) {
          hydrateTask1(saved);
        } else if (currentPrompt.task === 2 && saved) {
          hydrateTask2(saved);
        }
        // Only auto-pick the mode if the user hasn't already picked one for this prompt
        // (e.g. clicking "Guided writing" while this is still loading must win).
        if (currentPrompt.task === 1) {
          const guide = buildGenericTask1Guide(currentPrompt.promptText);
          const savedGuide = prog?.feedback?.task1Guide;
          let progress: WritingTask1GuideProgress | null = null;
          try {
            progress = savedGuide
              ? parseGuideProgress(savedGuide, guide.sentences.length)
              : null;
          } catch (err) {
            console.error("[writing] failed to parse task1 guide progress", err);
          }
          setGuideProgress(progress ?? emptyGuideProgress(guide.sentences.length));
          if (!userChangedModeRef.current) {
            setPromptMode(progress?.preWriteDone ? "guide" : "free");
          }
        } else {
          const savedT2Guide = prog?.feedback?.task2Guide;
          let progress: WritingTask2GuideProgress | null = null;
          try {
            progress = savedT2Guide ? parseTask2GuideProgress(savedT2Guide) : null;
          } catch (err) {
            console.error("[writing] failed to parse task2 guide progress", err);
          }
          setTask2GuideProgress(progress ?? emptyTask2GuideProgress());
          if (!userChangedModeRef.current) {
            setPromptMode(progress && progress.step > 1 ? "guide" : "free");
          }
        }
        skipAutosaveRef.current = false;
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("[writing] failed to load writing progress", err);
        skipAutosaveRef.current = false;
      });

    return () => {
      cancelled = true;
    };
  }, [
    currentPrompt,
    setId,
    clearTask1,
    clearTask2,
    clearError,
    hydrateTask1,
    hydrateTask2,
  ]);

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
    if (!user || skipAutosaveRef.current || !currentPrompt) return;
    const timer = window.setTimeout(() => {
      const feedback =
        currentPrompt.task === 1
          ? {
              task1: feedbackRef.current.task1,
              task1Guide: guideProgress,
            }
          : {
              task2: feedbackRef.current.task2,
              task2Guide: task2GuideProgress,
            };
      void upsertWritingProgress({
        setId,
        testId: writingCustomTestIdForPrompt(currentPrompt.promptId),
        task1Html: currentPrompt.task === 1 ? essayHtml : "",
        task2Html: currentPrompt.task === 2 ? essayHtml : "",
        feedback,
        isPublic,
      });
    }, 1400);
    return () => window.clearTimeout(timer);
  }, [
    user,
    setId,
    currentPrompt,
    essayHtml,
    isPublic,
    guideProgress,
    task2GuideProgress,
  ]);

  const isLoadingCurrent =
    loadingTask !== null &&
    currentPrompt != null &&
    loadingTask === currentPrompt.task;
  const displayedFeedback =
    currentFeedback?.feedback ?? (isLoadingCurrent ? null : storedFeedback);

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

  async function handleDeletePrompt(promptId: string) {
    if (
      typeof window !== "undefined" &&
      !window.confirm(t("confirmDeletePrompt"))
    ) {
      return;
    }
    await deleteWritingPrompt(topicId, promptId);
    await refresh();
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-2xl">
            {topicName || t("writingCustomTopicsTitle")}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void togglePublic()}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium"
          >
            {isPublic ? (
              <Globe className="h-4 w-4" />
            ) : (
              <GlobeLock className="h-4 w-4" />
            )}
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

      <WritingTopicReviewLayer topicId={topicId}>
        {currentPrompt ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
              {(() => {
                const accent = writingTaskAccent(currentPrompt.task);
                return (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-700 sm:px-6">
                      <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                        <span
                          className={`inline-flex shrink-0 rounded-md px-2.5 py-0.5 text-xs font-medium ${accent.badge}`}
                        >
                          {currentPrompt.taskTitle}
                        </span>
                        <span className="text-sm text-zinc-500 dark:text-zinc-400">
                          {t("writingPromptN").replace(
                            "{n}",
                            String(currentPrompt.number),
                          )}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <WritingPracticeModeTabs
                          mode={promptMode}
                          task={currentPrompt.task}
                          onModeChange={handleModeChange}
                          t={t}
                          ariaLabel={currentPrompt.taskTitle}
                        />
                        {totalPrompts > 1 ? (
                          <span className="text-xs font-medium text-zinc-400">
                            {t("speakingExamRunnerProgress")
                              .replace("{current}", String(promptPage + 1))
                              .replace("{total}", String(totalPrompts))}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    {promptMode === "guide" &&
                    currentPrompt.task === 1 &&
                    task1Guide ? (
                      <div className="px-5 py-5 sm:px-6 sm:py-6">
                        {guideMergedHint ? (
                          <p className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                            {t("writingGuideMergedToast")}
                          </p>
                        ) : null}
                        <WritingTask1SplitLayout
                          imageUrl={currentImageUrl}
                          imageAlt={t("writingTask1ImageAlt")}
                          imageLoading={
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" />
                              {t("writingTask1DiagramLoading")}
                            </>
                          }
                          prompt={
                            <div
                              ref={promptBodyRef}
                              className="text-[15px] leading-7 text-zinc-800 dark:text-zinc-100"
                            >
                              <HighlightableSegment
                                id={`writing-custom-prompt-${currentPrompt.promptId}`}
                              >
                                <p className="whitespace-pre-line">
                                  {currentPrompt.promptText}
                                </p>
                              </HighlightableSegment>
                            </div>
                          }
                        >
                          <WritingTask1GuidePanel
                            guide={task1Guide}
                            prompt={currentPrompt.promptText}
                            imageUrl={currentImageUrl}
                            referenceVisualShownAside
                            progress={guideProgress}
                            locale={locale === "vi" ? "vi" : "en"}
                            onProgressChange={setGuideProgress}
                            onMergeToEssay={handleMergeGuideToEssay}
                            t={t}
                          />
                        </WritingTask1SplitLayout>
                      </div>
                    ) : null}

                    {promptMode === "guide" &&
                    currentPrompt.task === 2 ? (
                      <div className="px-5 py-5 sm:px-6 sm:py-6">
                        <div className="mb-4 rounded-xl border border-zinc-200 bg-zinc-50/50 p-4 dark:border-zinc-700 dark:bg-zinc-800/50">
                          <p className="whitespace-pre-line text-zinc-900 dark:text-zinc-100">
                            {currentPrompt.promptText}
                          </p>
                        </div>
                        <WritingTask2GuideWorkspace
                          prompt={currentPrompt.promptText}
                          progress={task2GuideProgress}
                          onProgressChange={setTask2GuideProgress}
                          onEssayHtmlSync={handleTask2EssayHtmlSync}
                          locale={locale === "vi" ? "vi" : "en"}
                          t={t}
                          editorPanel={
                            <>
                              <RichTextEditor
                                value={essayHtml}
                                onChange={setEssayHtml}
                                minHeightClassName="min-h-[240px]"
                              />
                              <div className="mt-3">
                                <WritingReviewButton
                                  task={2}
                                  wordCount={wordCount}
                                  minWords={minWordsForWritingFeedback(2)}
                                  loading={loadingTask === 2}
                                  disabled={false}
                                  onClick={() => {
                                    clearError();
                                    void requestFeedback({
                                      task: 2,
                                      prompt: currentPrompt.promptText,
                                      imageUrl: null,
                                      essayHtml,
                                    });
                                  }}
                                  t={t}
                                />
                              </div>
                              {displayedFeedback ? (
                                <WritingFeedbackPanel
                                  task={2}
                                  feedback={displayedFeedback}
                                  imageFallback={currentFeedback?.imageFallback}
                                  uniformBands={currentFeedback?.uniformBands}
                                  t={t}
                                />
                              ) : null}
                              {errorTask?.task === 2 ? (
                                <p
                                  className="mt-3 text-sm text-rose-600 dark:text-rose-400"
                                  role="alert"
                                >
                                  {errorTask.message === "too_short"
                                    ? t("writingFeedbackErrorShort")
                                    : errorTask.message === "network"
                                      ? t("writingFeedbackErrorNetwork")
                                      : t("writingFeedbackErrorGeneric")}
                                </p>
                              ) : null}
                            </>
                          }
                        />
                      </div>
                    ) : null}

                    {promptMode === "free" ? (
                      currentPrompt.task === 1 ? (
                        <div className="px-5 py-5 sm:px-6 sm:py-6">
                          <WritingTask1SplitLayout
                            imageUrl={currentImageUrl}
                            imageAlt={t("writingTask1ImageAlt")}
                            imageLoading={
                              <>
                                <Loader2 className="h-4 w-4 animate-spin" />
                                {t("writingTask1DiagramLoading")}
                              </>
                            }
                            prompt={
                              <div
                                ref={promptBodyRef}
                                className="text-[15px] leading-7 text-zinc-800 dark:text-zinc-100"
                              >
                                <HighlightableSegment
                                  id={`writing-custom-prompt-${currentPrompt.promptId}`}
                                >
                                  <p className="whitespace-pre-line">
                                    {currentPrompt.promptText}
                                  </p>
                                </HighlightableSegment>
                              </div>
                            }
                          >
                            <RichTextEditor
                              value={essayHtml}
                              onChange={setEssayHtml}
                              minHeightClassName="min-h-[280px] lg:min-h-[360px]"
                            />
                            <div className="mt-3">
                              <WritingReviewButton
                                task={1}
                                wordCount={wordCount}
                                minWords={minWordsForWritingFeedback(1)}
                                loading={loadingTask === 1}
                                disabled={false}
                                onClick={() => {
                                  clearError();
                                  void requestFeedback({
                                    task: 1,
                                    prompt: currentPrompt.promptText,
                                    imageUrl: currentImageUrl,
                                    essayHtml,
                                  });
                                }}
                                t={t}
                              />
                            </div>
                            {displayedFeedback ? (
                              <WritingFeedbackPanel
                                task={1}
                                feedback={displayedFeedback}
                                imageFallback={currentFeedback?.imageFallback}
                                uniformBands={currentFeedback?.uniformBands}
                                t={t}
                              />
                            ) : null}
                            {errorTask?.task === 1 ? (
                              <p
                                className="mt-3 text-sm text-rose-600 dark:text-rose-400"
                                role="alert"
                              >
                                {errorTask.message === "too_short"
                                  ? t("writingFeedbackErrorShort")
                                  : errorTask.message === "network"
                                    ? t("writingFeedbackErrorNetwork")
                                    : t("writingFeedbackErrorGeneric")}
                              </p>
                            ) : null}
                          </WritingTask1SplitLayout>
                        </div>
                      ) : (
                      <>
                    <article className="px-5 py-5 sm:px-6 sm:py-6">
                      <div
                        ref={promptBodyRef}
                        className="text-[15px] leading-7 text-zinc-800 dark:text-zinc-100"
                      >
                        <HighlightableSegment
                          id={`writing-custom-prompt-${currentPrompt.promptId}`}
                        >
                          <p className="whitespace-pre-line">
                            {currentPrompt.promptText}
                          </p>
                        </HighlightableSegment>
                      </div>
                    </article>

                    <div className="border-t border-zinc-200 px-5 py-4 dark:border-zinc-700 sm:px-6">
                      <RichTextEditor
                        value={essayHtml}
                        onChange={setEssayHtml}
                        minHeightClassName="min-h-[240px]"
                      />
                      <div className="mt-3">
                        <WritingReviewButton
                          task={2}
                          wordCount={wordCount}
                          minWords={minWordsForWritingFeedback(2)}
                          loading={loadingTask === 2}
                          disabled={false}
                          onClick={() => {
                            clearError();
                            void requestFeedback({
                              task: 2,
                              prompt: currentPrompt.promptText,
                              imageUrl: null,
                              essayHtml,
                            });
                          }}
                          t={t}
                        />
                      </div>
                      {displayedFeedback ? (
                        <WritingFeedbackPanel
                          task={2}
                          feedback={displayedFeedback}
                          imageFallback={currentFeedback?.imageFallback}
                          uniformBands={currentFeedback?.uniformBands}
                          t={t}
                        />
                      ) : null}
                      {errorTask?.task === 2 ? (
                        <p
                          className="mt-3 text-sm text-rose-600 dark:text-rose-400"
                          role="alert"
                        >
                          {errorTask.message === "too_short"
                            ? t("writingFeedbackErrorShort")
                            : errorTask.message === "network"
                              ? t("writingFeedbackErrorNetwork")
                              : t("writingFeedbackErrorGeneric")}
                        </p>
                      ) : null}
                    </div>
                      </>
                      )
                    ) : null}

                    <div className="flex justify-end border-t border-zinc-200 px-5 py-3 dark:border-zinc-700 sm:px-6">
                      <button
                        type="button"
                        onClick={() =>
                          void handleDeletePrompt(currentPrompt.promptId)
                        }
                        className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950"
                        title={t("deleteTopicTitle")}
                        aria-label={t("deleteTopicTitle")}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </>
                );
              })()}
            </div>

            <WritingSampleAnswersPanel
              task={currentPrompt.task}
              promptId={currentPrompt.promptId}
              promptText={currentPrompt.promptText}
              locale={locale === "vi" ? "vi" : "en"}
              t={t}
            />

            {totalPrompts > 1 ? (
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={promptPage <= 0}
                  onClick={() => setPromptPage((p) => Math.max(0, p - 1))}
                  className="inline-flex h-10 min-w-[7.5rem] items-center justify-center gap-1 rounded-xl border border-zinc-200 bg-white px-3 text-sm font-medium disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-800"
                >
                  <ChevronLeft className="h-4 w-4" />
                  {t("previousPage")}
                </button>
                <button
                  type="button"
                  disabled={promptPage >= totalPrompts - 1}
                  onClick={() =>
                    setPromptPage((p) => Math.min(totalPrompts - 1, p + 1))
                  }
                  className="inline-flex h-10 min-w-[7.5rem] items-center justify-center gap-1 rounded-xl border border-zinc-200 bg-white px-3 text-sm font-medium disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-800"
                >
                  {t("nextPage")}
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            ) : null}
          </div>
        ) : prompts.length === 0 ? null : (
          <p className="rounded-xl border border-dashed border-zinc-300 py-12 text-center text-sm text-zinc-500 dark:border-zinc-700">
            {t("writingTopicAutoFetchEmpty")}
          </p>
        )}
      </WritingTopicReviewLayer>
    </>
  );
}
