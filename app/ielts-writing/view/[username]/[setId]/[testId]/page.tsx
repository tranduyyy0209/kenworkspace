"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { notFound, useParams } from "next/navigation";
import { BookText, ChevronLeft, Link2 } from "lucide-react";
import {
  AddFlashcardModal,
  IeltsExamLookupStack,
  WritingFeedbackPanel,
  type IeltsExamToolbarState,
} from "@/components/ielts";
import { WritingTask1ChartVisual } from "@/components/ielts-writing/WritingTask1ChartVisual";
import { getWritingTest } from "@/lib/writing-data";
import { getWritingContent } from "@/lib/writing-content";
import { useI18n } from "@/components/i18n-provider";
import { isWritingCustomSetId } from "@/lib/custom-writing-ids";
import { parseStoredWritingFeedback } from "@/lib/ielts-writing-feedback-parse";
import {
  getPublicWritingByUsername,
  type PublicWritingDetail,
  upsertPublicWriting,
} from "@/lib/writing-progress";
import { countWordsFromHtml } from "@/lib/diary-stats";
import {
  essayPlainTextFromHtml,
  essaySelectionPlainOffsets,
  WRITING_ESSAY_SEGMENT_IDS,
} from "@/lib/ielts-writing-feedback";
import type { RichTextEditorHandle } from "@/components/RichTextEditor";
import {
  InlineReviewPopup,
  type InlineReviewContextType,
} from "@/components/ielts/InlineReviewPopup";

const RichTextEditor = dynamic(
  () => import("@/components/RichTextEditor").then((m) => m.RichTextEditor),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-[200px] animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-800" />
    ),
  },
);

const AUTOSAVE_MS = 1400;

export default function WritingPublicViewPage() {
  const { t } = useI18n();
  const params = useParams<{
    username: string;
    setId: string;
    testId: string;
  }>();
  const username = decodeURIComponent(params.username ?? "");
  const setId = params.setId ?? "";
  const testId = params.testId ?? "";
  const isCustom = isWritingCustomSetId(setId);
  const data = useMemo(
    () => (isCustom ? null : getWritingTest(setId, testId)),
    [isCustom, setId, testId],
  );
  const content = useMemo(
    () => (isCustom ? null : getWritingContent(setId, testId)),
    [isCustom, setId, testId],
  );
  const [publicRow, setPublicRow] = useState<PublicWritingDetail | null>(null);
  const [task1Html, setTask1Html] = useState("");
  const [task2Html, setTask2Html] = useState("");
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [saveHint, setSaveHint] = useState<"idle" | "saving" | "saved">("idle");
  const [linkCopied, setLinkCopied] = useState(false);
  const readyRef = useRef(false);
  const skipSaveRef = useRef(true);
  const contentRef = useRef<HTMLDivElement>(null);

  const [essayToolbar, setEssayToolbar] = useState<
    (IeltsExamToolbarState & {
      task: 1 | 2;
      segmentId: string;
      start: number;
      end: number;
    }) | null
  >(null);
  const [aiReview, setAiReview] = useState<{
    x: number;
    y: number;
    selectedText: string;
    context?: string;
    contextType: InlineReviewContextType;
  } | null>(null);
  const task1EditorRef = useRef<RichTextEditorHandle>(null);
  const task2EditorRef = useRef<RichTextEditorHandle>(null);
  const [showFlashcardModal, setShowFlashcardModal] = useState(false);
  const [flashcardInitialWord, setFlashcardInitialWord] = useState("");
  const [flashcardInitialExample, setFlashcardInitialExample] = useState("");

  const shareUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/ielts-writing/view/${encodeURIComponent(username)}/${setId}/${testId}`
      : "";

  useEffect(() => {
    if (!username || !setId || !testId) return;
    let cancelled = false;
    setLoading(true);
    setMissing(false);
    readyRef.current = false;
    skipSaveRef.current = true;
    void getPublicWritingByUsername(username, setId, testId).then((row) => {
      if (cancelled) return;
      if (!row) {
        setMissing(true);
        setPublicRow(null);
        setTask1Html("");
        setTask2Html("");
      } else {
        setPublicRow(row);
        setTask1Html(row.task1Html);
        setTask2Html(row.task2Html);
      }
      setLoading(false);
      readyRef.current = true;
      skipSaveRef.current = false;
    });
    return () => {
      cancelled = true;
    };
  }, [username, setId, testId]);

  useEffect(() => {
    if (!readyRef.current || skipSaveRef.current) return;
    if (!username || !setId || !testId || missing) return;
    setSaveHint("saving");
    const timer = window.setTimeout(() => {
      void upsertPublicWriting({
        username,
        setId,
        testId,
        task1Html,
        task2Html,
      }).then((r) => {
        if (r.ok) setSaveHint("saved");
      });
    }, AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
  }, [task1Html, task2Html, username, setId, testId, missing]);

  const copyLink = useCallback(() => {
    if (!shareUrl) return;
    void navigator.clipboard.writeText(shareUrl).then(() => {
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2000);
    });
  }, [shareUrl]);

  const openEssayToolbar = useCallback(
    (
      task: 1 | 2,
      text: string,
      x: number,
      y: number,
      meta?: { approxPlainStart: number; approxPlainEnd: number },
    ) => {
      const html = task === 1 ? task1Html : task2Html;
      const segmentId =
        task === 1 ? WRITING_ESSAY_SEGMENT_IDS.task1 : WRITING_ESSAY_SEGMENT_IDS.task2;
      const offsets = meta
        ? essaySelectionPlainOffsets(html, text, meta.approxPlainStart)
        : null;
      setEssayToolbar({
        anchor: { x, top: y - 8, bottom: y },
        selectedText: text,
        sentenceContext: essayPlainTextFromHtml(html),
        hasHighlightId: false,
        task,
        segmentId,
        start: offsets?.start ?? 0,
        end: offsets?.end ?? text.trim().length,
      });
    },
    [task1Html, task2Html],
  );

  const insertEssayTextFromTranslation = useCallback(
    (text: string) => {
      const ref = essayToolbar?.task === 2 ? task2EditorRef : task1EditorRef;
      ref.current?.replaceSelection(text);
    },
    [essayToolbar?.task],
  );

  if (!isCustom && !data) notFound();

  const customTopic = publicRow?.customTopic;
  const task1Prompt = customTopic?.prompts.find((p) => p.task === 1);
  const task2Prompt = customTopic?.prompts.find((p) => p.task === 2);
  const task1Fb = parseStoredWritingFeedback(publicRow?.feedback?.task1);
  const task2Fb = parseStoredWritingFeedback(publicRow?.feedback?.task2);
  const examLabel = isCustom
    ? customTopic?.title ?? t("writingCustomTopicsTitle")
    : data!.set.examLabel;
  const testLabel = isCustom ? t("writingTask1") + " & " + t("writingTask2") : data!.label;

  const hasContent =
    countWordsFromHtml(task1Html) > 0 || countWordsFromHtml(task2Html) > 0;

  return (
    <div className="w-full space-y-4">
      <nav className="flex flex-wrap items-center justify-between gap-2 rounded-b-lg border-b border-zinc-200 bg-zinc-100 px-5 py-3 text-sm text-zinc-700 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded bg-zinc-700 text-zinc-100 dark:bg-zinc-600">
            <BookText className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <p className="font-semibold uppercase tracking-wide text-zinc-900 dark:text-zinc-100">
              {t("ieltsWritingTest")}
            </p>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              @{username} · {examLabel} – {testLabel}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {saveHint === "saved" ? (
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              {t("writingSavedToCloud")}
            </span>
          ) : saveHint === "saving" ? (
            <span className="text-xs text-zinc-500">{t("pleaseWait")}</span>
          ) : null}
          {shareUrl ? (
            <button
              type="button"
              onClick={copyLink}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200"
            >
              <Link2 className="h-3.5 w-3.5" />
              {linkCopied ? t("writingShareLinkCopied") : t("writingShareLink")}
            </button>
          ) : null}
          <Link
            href="/ielts/writing"
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-200 px-3 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-300 dark:bg-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-600"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>{t("testList")}</span>
          </Link>
        </div>
      </nav>

      {!loading && !missing && hasContent ? (
        <div className="rounded-xl border border-sky-200/80 bg-sky-50/80 px-4 py-3 text-sm text-sky-950 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-100">
          <p className="font-medium">{t("writingTutorEditBannerTitle")}</p>
          <p className="mt-1 text-xs leading-relaxed text-sky-900/90 dark:text-sky-200/90">
            {t("writingTutorEditBannerBody")}
          </p>
        </div>
      ) : null}

      {loading ? (
        <p className="text-sm text-zinc-500">{t("loadingDots")}</p>
      ) : missing || !hasContent ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-8 dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-zinc-600 dark:text-zinc-400">{t("writingNotPublic")}</p>
        </div>
      ) : content || isCustom ? (
        <div
          ref={contentRef}
          className="space-y-8 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
        >
          <section className="border-b border-zinc-200 pb-8 dark:border-zinc-700">
            <h2 className="mb-3 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              {t("writingTask1")}
            </h2>
            <div className="mb-4 rounded-xl border border-zinc-200 bg-zinc-50/50 p-4 dark:border-zinc-700 dark:bg-zinc-800/50">
              <p className="whitespace-pre-line text-zinc-900 dark:text-zinc-100">
                {isCustom ? task1Prompt?.prompt_text : content!.task1.prompt}
              </p>
            </div>
            {(isCustom ? task1Prompt?.image_url : content!.task1.imageUrl) ? (
              <WritingTask1ChartVisual
                imageUrl={
                  (isCustom ? task1Prompt!.image_url : content!.task1.imageUrl)!
                }
                alt={t("writingTask1ImageAlt")}
                className="relative mb-4 aspect-video max-h-80 w-full overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-700"
              />
            ) : null}
            <label className="mb-2 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
              {t("writingTask1Label")}
            </label>
            <RichTextEditor
              ref={task1EditorRef}
              value={task1Html}
              onChange={setTask1Html}
              placeholder={t("writingTask1Placeholder")}
              minHeightClassName="min-h-[200px]"
              onTextSelected={(text, x, y, meta) => {
                openEssayToolbar(1, text, x, y, meta);
              }}
            />
            {task1Fb ? (
              <WritingFeedbackPanel task={1} feedback={task1Fb} t={t} />
            ) : null}
          </section>
          <section className="pt-2">
            <h2 className="mb-3 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              {t("writingTask2")}
            </h2>
            <div className="mb-4 rounded-xl border border-zinc-200 bg-zinc-50/50 p-4 dark:border-zinc-700 dark:bg-zinc-800/50">
              <p className="whitespace-pre-line text-zinc-900 dark:text-zinc-100">
                {isCustom ? task2Prompt?.prompt_text : content!.task2.prompt}
              </p>
            </div>
            <label className="mb-2 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
              {t("writingTask2Label")}
            </label>
            <RichTextEditor
              ref={task2EditorRef}
              value={task2Html}
              onChange={setTask2Html}
              placeholder={t("writingTask2Placeholder")}
              minHeightClassName="min-h-[300px]"
              onTextSelected={(text, x, y, meta) => {
                openEssayToolbar(2, text, x, y, meta);
              }}
            />
            {task2Fb ? (
              <WritingFeedbackPanel task={2} feedback={task2Fb} t={t} />
            ) : null}
          </section>

          {essayToolbar ? (
            <IeltsExamLookupStack
              toolbar={essayToolbar}
              dismissRootRef={contentRef}
              showHighlightButtons={false}
              onHighlight={() => {}}
              onUnhighlight={() => {}}
              onFlashcard={(word) => {
                setFlashcardInitialWord(word);
                setFlashcardInitialExample(essayToolbar.sentenceContext?.trim() ?? "");
                setShowFlashcardModal(true);
                setEssayToolbar(null);
              }}
              onAiReview={(text) => {
                setAiReview({
                  x: essayToolbar.anchor.x,
                  y: essayToolbar.anchor.top,
                  selectedText: text,
                  context: essayToolbar.sentenceContext ?? undefined,
                  contextType:
                    essayToolbar.task === 1 ? "writing-task1" : "writing-task2",
                });
                setEssayToolbar(null);
              }}
              onInsertText={insertEssayTextFromTranslation}
              onClose={() => setEssayToolbar(null)}
            />
          ) : null}

          {aiReview ? (
            <InlineReviewPopup
              x={aiReview.x}
              y={aiReview.y}
              selectedText={aiReview.selectedText}
              context={aiReview.context}
              contextType={aiReview.contextType}
              onClose={() => setAiReview(null)}
            />
          ) : null}

          {showFlashcardModal ? (
            <AddFlashcardModal
              initialWord={flashcardInitialWord}
              initialExample={flashcardInitialExample}
              onClose={() => {
                setShowFlashcardModal(false);
                setFlashcardInitialWord("");
                setFlashcardInitialExample("");
              }}
            />
          ) : null}
        </div>
      ) : (
        <div className="rounded-2xl border border-zinc-200 bg-white p-8 dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-zinc-600 dark:text-zinc-400">{t("writingNoContent")}</p>
        </div>
      )}
    </div>
  );
}
