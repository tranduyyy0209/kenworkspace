"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AddFlashcardModal,
  HighlightableSegment,
  HighlightsContext,
  HighlightToolbar,
  getSelectionHighlightInfo,
  type Highlight,
} from "@/components/ielts";
import { SpeakingExamRunner } from "@/components/ielts-speaking/exam-runner";
import { PracticeModal } from "@/components/ielts-speaking/practice-modal";
import type { SpeakingPartContent } from "@/lib/speaking-cam-content";
import {
  camExamFromContent,
  camQuestionId,
  camTutorSharePath,
} from "@/lib/speaking-cam-questions";
import {
  isSpeakingPartFullyRecorded,
} from "@/lib/daily-ielts-speaking-part-mark";
import type { SpeakingQuestion } from "@/lib/ielts-speaking-storage";
import { markSpeakingPracticeDailyTask } from "@/lib/daily-ielts-speaking-task";
import { getSentenceContextFromRange } from "@/lib/selection-sentence-context";
import { useI18n } from "@/components/i18n-provider";
import { CheckCircle2, Copy, Link2, Mic, Play } from "lucide-react";
import Link from "next/link";

type ProgressMap = Record<
  string,
  {
    draft: string;
    shareId?: string;
    hasRecording: boolean;
    overallBand?: number;
  }
>;

export function SpeakingCamTestView({
  setId,
  testId,
  content,
  topicName,
}: {
  setId: string;
  testId: string;
  content: SpeakingPartContent;
  topicName: string;
  examLabel: string;
  testLabel: string;
}) {
  const { t } = useI18n();
  const [progress, setProgress] = useState<ProgressMap>({});
  const [practiceQuestion, setPracticeQuestion] = useState<SpeakingQuestion | null>(
    null,
  );
  const [continuousOpen, setContinuousOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  const contentRef = useRef<HTMLDivElement>(null);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [toolbar, setToolbar] = useState<{
    x: number;
    y: number;
    segmentId: string;
    start: number;
    end: number;
    highlightId?: string;
    selectedText: string;
    sentenceContext?: string | null;
  } | null>(null);
  const [showFlashcardModal, setShowFlashcardModal] = useState(false);
  const [flashcardInitialWord, setFlashcardInitialWord] = useState("");
  const [flashcardInitialExample, setFlashcardInitialExample] = useState("");

  const refreshProgress = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/ielts-speaking/cam-progress?setId=${encodeURIComponent(setId)}&testId=${encodeURIComponent(testId)}&topicName=${encodeURIComponent(topicName)}`,
      );
      const data = await res.json();
      if (res.ok && data.byQuestionId) {
        setProgress(data.byQuestionId as ProgressMap);
      }
    } catch {
      /* ignore */
    }
  }, [setId, testId, topicName]);

  useEffect(() => {
    void refreshProgress();
  }, [refreshProgress]);

  useEffect(() => {
    if (Object.keys(progress).length === 0) return;
    const questions = [
      ...content.part1.map((q) => ({ id: camQuestionId(setId, testId, "1", q.number), part: "1" as const })),
      ...content.part2.map((q) => ({ id: camQuestionId(setId, testId, "2", q.number), part: "2" as const })),
      ...content.part3.map((q) => ({ id: camQuestionId(setId, testId, "3", q.number), part: "3" as const })),
    ];
    for (const part of ["1", "2", "3"] as const) {
      if (isSpeakingPartFullyRecorded(questions, progress, part)) {
        markSpeakingPracticeDailyTask();
        break;
      }
    }
  }, [progress, content, setId, testId]);

  const exam = camExamFromContent(setId, testId, content, topicName);

  async function copyTutorLink() {
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}${camTutorSharePath(setId, testId)}`
        : camTutorSharePath(setId, testId);
    try {
      await navigator.clipboard.writeText(url);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      /* ignore */
    }
  }

  const addHighlight = useCallback((segmentId: string, start: number, end: number) => {
    if (start >= end) return;
    setHighlights((prev) => [...prev, { id: crypto.randomUUID(), segmentId, start, end }]);
  }, []);

  const removeHighlight = useCallback((id: string) => {
    setHighlights((prev) => prev.filter((h) => h.id !== id));
  }, []);

  const updateHighlightComment = useCallback((id: string, comment: string) => {
    setHighlights((prev) =>
      prev.map((h) => (h.id === id ? { ...h, comment } : h)),
    );
  }, []);

  useEffect(() => {
    const onMouseUp = () => {
      if (!contentRef.current) return;
      setTimeout(() => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
          setToolbar(null);
          return;
        }
        const range = sel.getRangeAt(0);
        const inContent =
          contentRef.current?.contains(range.startContainer) ||
          contentRef.current?.contains(range.endContainer);
        if (!inContent) {
          setToolbar(null);
          return;
        }
        const info = getSelectionHighlightInfo(sel, highlights);
        if (!info) {
          setToolbar(null);
          return;
        }
        setToolbar({
          x: info.x,
          y: info.y,
          segmentId: info.segmentId,
          start: info.start,
          end: info.end,
          highlightId: info.highlightId,
          selectedText: sel.toString(),
          sentenceContext: getSentenceContextFromRange(range),
        });
      }, 0);
    };
    document.addEventListener("mouseup", onMouseUp);
    return () => document.removeEventListener("mouseup", onMouseUp);
  }, [highlights]);

  function openPractice(part: "1" | "2" | "3", number: number, text: string) {
    setPracticeQuestion({
      id: camQuestionId(setId, testId, part, number),
      topicId: `cam:${setId}:${testId}`,
      text,
      part,
      createdAt: "",
    });
  }

  function QuestionActions({
    part,
    number,
    text,
  }: {
    part: "1" | "2" | "3";
    number: number;
    text: string;
  }) {
    const qid = camQuestionId(setId, testId, part, number);
    const p = progress[qid];
    return (
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-zinc-200/80 pt-3 dark:border-zinc-700">
        <button
          type="button"
          onClick={() => openPractice(part, number, text)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          <Mic className="h-3.5 w-3.5" />
          {t("speakingCamPracticeQuestion")}
        </button>
        {p?.hasRecording ? (
          <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {t("speakingCamRecorded")}
            {p.overallBand != null ? ` · ${t("bandN").replace("{n}", String(p.overallBand))}` : ""}
          </span>
        ) : null}
        {p?.shareId ? (
          <Link
            href={`/ielts-speaking/share/${encodeURIComponent(p.shareId)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-700 hover:underline dark:text-zinc-300"
          >
            <Link2 className="h-3 w-3" />
            {t("speakingTutorLink")}
          </Link>
        ) : null}
      </div>
    );
  }

  return (
    <>
      {continuousOpen ? (
        <SpeakingExamRunner
          exam={exam}
          onExit={() => {
            setContinuousOpen(false);
            void refreshProgress();
          }}
          onComplete={() => {
            setContinuousOpen(false);
            void refreshProgress();
          }}
        />
      ) : null}

      {practiceQuestion ? (
        <PracticeModal
          question={practiceQuestion}
          topicName={topicName}
          onClose={() => {
            setPracticeQuestion(null);
            void refreshProgress();
          }}
        />
      ) : null}

      <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-zinc-50/80 p-4 dark:border-zinc-800 dark:bg-zinc-900/60 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {t("speakingCamPracticeTitle")}
          </p>
          <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
            {t("speakingCamPracticeDesc")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setContinuousOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            <Play className="h-4 w-4" />
            {t("speakingExamContinuous")}
          </button>
          <button
            type="button"
            onClick={() => void copyTutorLink()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
          >
            <Copy className="h-4 w-4" />
            {linkCopied ? t("speakingTutorLinkCopied") : t("speakingCamTutorLinkFull")}
          </button>
        </div>
      </div>

      <HighlightsContext.Provider value={{ highlights, addHighlight, removeHighlight, updateHighlightComment }}>
        <div ref={contentRef} className="space-y-8 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          {content.part1.length > 0 && (
            <section>
              <h2 className="mb-4 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                {t("speakingPart1")}
              </h2>
              <ul className="space-y-3">
                {content.part1.map((q) => (
                  <li
                    key={q.number}
                    className="rounded-xl border border-zinc-200 bg-zinc-50/50 p-4 dark:border-zinc-700 dark:bg-zinc-800/50"
                  >
                    <span className="text-xs font-medium text-zinc-500">
                      {t("speakingQuestionN").replace("{n}", String(q.number))}
                    </span>
                    <p className="mt-1 text-zinc-900 dark:text-zinc-100">
                      <HighlightableSegment id={`speaking-p1-q${q.number}`}>
                        {q.text}
                      </HighlightableSegment>
                    </p>
                    <QuestionActions part="1" number={q.number} text={q.text} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {content.part2.length > 0 && (
            <section>
              <h2 className="mb-4 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                {t("speakingPart2CueCard")}
              </h2>
              <ul className="space-y-3">
                {content.part2.map((q) => (
                  <li
                    key={q.number}
                    className="rounded-xl border-2 border-amber-200 bg-amber-50/50 p-4 dark:border-amber-800 dark:bg-amber-950/30"
                  >
                    <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                      {t("speakingQuestionN").replace("{n}", String(q.number))}
                    </span>
                    <p className="mt-1 whitespace-pre-line text-zinc-900 dark:text-zinc-100">
                      <HighlightableSegment id={`speaking-p2-q${q.number}`}>
                        {q.text}
                      </HighlightableSegment>
                    </p>
                    <QuestionActions part="2" number={q.number} text={q.text} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {content.part3.length > 0 && (
            <section>
              <h2 className="mb-4 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                {t("speakingPart3")}
              </h2>
              <ul className="space-y-3">
                {content.part3.map((q) => (
                  <li
                    key={q.number}
                    className="rounded-xl border border-zinc-200 bg-zinc-50/50 p-4 dark:border-zinc-700 dark:bg-zinc-800/50"
                  >
                    <span className="text-xs font-medium text-zinc-500">
                      {t("speakingQuestionN").replace("{n}", String(q.number))}
                    </span>
                    <p className="mt-1 text-zinc-900 dark:text-zinc-100">
                      <HighlightableSegment id={`speaking-p3-q${q.number}`}>
                        {q.text}
                      </HighlightableSegment>
                    </p>
                    <QuestionActions part="3" number={q.number} text={q.text} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        {toolbar && (
          <HighlightToolbar
            x={toolbar.x}
            y={toolbar.y}
            hasHighlightId={!!toolbar.highlightId}
            selectedText={toolbar.selectedText}
            onHighlight={() => {
              addHighlight(toolbar.segmentId, toolbar.start, toolbar.end);
              window.getSelection()?.removeAllRanges();
              setToolbar(null);
            }}
            onUnhighlight={() => {
              if (toolbar.highlightId) removeHighlight(toolbar.highlightId);
              window.getSelection()?.removeAllRanges();
              setToolbar(null);
            }}
            onFlashcard={(word) => {
              setFlashcardInitialWord(word);
              setFlashcardInitialExample(toolbar.sentenceContext?.trim() ?? "");
              setShowFlashcardModal(true);
              window.getSelection()?.removeAllRanges();
              setToolbar(null);
            }}
          />
        )}

        {showFlashcardModal && (
          <AddFlashcardModal
            initialWord={flashcardInitialWord}
            initialExample={flashcardInitialExample}
            onClose={() => {
              setShowFlashcardModal(false);
              setFlashcardInitialWord("");
              setFlashcardInitialExample("");
            }}
          />
        )}
      </HighlightsContext.Provider>
    </>
  );
}
