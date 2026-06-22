"use client";

import type { RefObject } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, Loader2, RefreshCw } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import {
  questionNavAnsweredClass,
  questionNavUnansweredClass,
} from "@/components/ielts";
import {
  IeltsExamSplitLayout,
  IELTS_EXAM_SPLIT_DEFAULT_PCT,
  IELTS_EXAM_SPLIT_MAX_PCT,
  IELTS_EXAM_SPLIT_MIN_PCT,
} from "@/components/ielts/IeltsExamSplitLayout";
import { IeltsExamSectionFrame } from "@/components/ielts/IeltsExamSectionFrame";
import {
  beginIeltsExamSplitDrag,
  useIeltsExamSplitResize,
} from "@/components/ielts/useIeltsExamSplitResize";
import { ArticleReadBody } from "@/components/articles/article-read-body";
import { ARTICLE_READ_BODY_CLASS } from "@/lib/article-read-body-class";
import { ReadingBlockRenderer } from "@/components/reading/ReadingBlockRenderer";
import { ReadingExplanationProvider } from "@/components/reading/ReadingExplanationContext";
import type { ArticleReadingQuiz } from "@/lib/article-reading-quiz-api";
import { articleReadingQuizTypesKey, countGapAnswerWords } from "@/lib/article-reading-quiz-api";
import {
  clearCachedArticleReadingQuiz,
  getCachedArticleReadingQuiz,
  setCachedArticleReadingQuiz,
} from "@/lib/article-reading-quiz-cache";
import {
  indexArticleQuizResults,
  scoreArticleReadingQuiz,
} from "@/lib/article-reading-quiz-score";
import { scrollPassageToEvidenceQuote } from "@/lib/ielts-explanation/scroll-to-evidence";
import type { ReadingQuestionResult } from "@/lib/ielts-explanation/map-submit-results";
import type { ParsedExplanation } from "@/lib/ielts-explanation/types";

type Props = {
  cacheKey: string;
  title: string;
  html: string;
  sourceUrl?: string | null;
  articleBodyRef: RefObject<HTMLDivElement | null>;
  bodyClassName?: string;
  onContentReady?: () => void;
  /** Hide duplicate passage above when split exam is active. */
  onExamActiveChange?: (active: boolean) => void;
};

type QuizViewType = "tfng" | "mcq" | "gap";

function filterQuizByTypes(
  quiz: ArticleReadingQuiz,
  enabled: Record<QuizViewType, boolean>,
): ArticleReadingQuiz {
  const filteredBlocks = quiz.blocks.filter((b) => {
    if (b.type === "trueFalseNg") return enabled.tfng;
    if (b.type === "multipleChoice") return enabled.mcq;
    if (b.type === "sentenceCompletion") return enabled.gap;
    return true;
  });

  const qNums = new Set<number>();
  for (const b of filteredBlocks) {
    if (b.type === "trueFalseNg") b.questions.forEach((q) => qNums.add(q.qNum));
    if (b.type === "multipleChoice") b.questions.forEach((q) => qNums.add(q.qNum));
    if (b.type === "sentenceCompletion") b.items.forEach((q) => qNums.add(q.qNum));
  }

  const correctAnswers: ArticleReadingQuiz["correctAnswers"] = {};
  const evidenceByQuestion: ArticleReadingQuiz["evidenceByQuestion"] = {};
  for (const n of [...qNums].sort((a, b) => a - b)) {
    if (quiz.correctAnswers[n] !== undefined) correctAnswers[n] = quiz.correctAnswers[n]!;
    if (quiz.evidenceByQuestion[n] !== undefined) evidenceByQuestion[n] = quiz.evidenceByQuestion[n]!;
  }

  return {
    blocks: filteredBlocks,
    correctAnswers,
    evidenceByQuestion,
    questionCount: qNums.size,
  };
}

function collectQuestionNumbers(quiz: ArticleReadingQuiz): number[] {
  const nums = new Set<number>();
  for (const block of quiz.blocks) {
    if (block.type === "trueFalseNg") {
      block.questions.forEach((q) => nums.add(q.qNum));
    } else if (block.type === "multipleChoice") {
      block.questions.forEach((q) => nums.add(q.qNum));
    } else if (block.type === "sentenceCompletion") {
      block.items.forEach((q) => nums.add(q.qNum));
    }
  }
  return [...nums].sort((a, b) => a - b);
}

export function ArticleReadingPractice({
  cacheKey,
  title,
  html,
  sourceUrl,
  articleBodyRef,
  bodyClassName = ARTICLE_READ_BODY_CLASS,
  onContentReady,
  onExamActiveChange,
}: Props) {
  const { t, locale } = useI18n();
  const [quiz, setQuiz] = useState<ArticleReadingQuiz | null>(() => {
    const cached = getCachedArticleReadingQuiz(
      `${cacheKey}::${articleReadingQuizTypesKey({ tfng: true, mcq: true, gap: true })}`,
    );
    return cached
      ? {
          blocks: cached.blocks,
          correctAnswers: cached.correctAnswers,
          evidenceByQuestion: cached.evidenceByQuestion,
          questionCount: cached.questionCount,
        }
      : null;
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [results, setResults] = useState<Record<number, ReadingQuestionResult>>(
    {},
  );
  const [explanations, setExplanations] = useState<
    Record<number, ParsedExplanation>
  >({});
  const [scoreSummary, setScoreSummary] = useState<{
    correctCount: number;
    totalCount: number;
    band: number | null;
  } | null>(null);
  const generateGenRef = useRef(0);
  const reviewStoragePrefix = useMemo(
    () => `article-quiz-${cacheKey.length > 120 ? cacheKey.slice(0, 120) : cacheKey}`,
    [cacheKey],
  );
  const [enabledTypes, setEnabledTypes] = useState<Record<QuizViewType, boolean>>({
    tfng: true,
    mcq: true,
    gap: true,
  });
  const passageScrollRef = useRef<HTMLDivElement | null>(null);
  const questionsRef = useRef<HTMLDivElement | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const isDraggingSplitRef = useRef(false);
  const [passagePct, setPassagePct] = useState(IELTS_EXAM_SPLIT_DEFAULT_PCT);

  useIeltsExamSplitResize(
    splitContainerRef,
    isDraggingSplitRef,
    setPassagePct,
    IELTS_EXAM_SPLIT_MIN_PCT,
    IELTS_EXAM_SPLIT_MAX_PCT,
  );

  const quizCacheKey = useMemo(
    () => `${cacheKey}::${articleReadingQuizTypesKey(enabledTypes)}`,
    [cacheKey, enabledTypes],
  );

  useEffect(() => {
    if (!quiz) return;
    for (const ans of Object.values(quiz.correctAnswers)) {
      const s = String(ans ?? "");
      if (/^(TRUE|FALSE|NOT GIVEN)$/i.test(s)) continue;
      if (/^[A-D]$/i.test(s)) continue;
      if (countGapAnswerWords(s) > 2) {
        clearCachedArticleReadingQuiz(quizCacheKey);
        setQuiz(null);
        setAnswers({});
        setSubmitted(false);
        setResults({});
        setExplanations({});
        setScoreSummary(null);
        break;
      }
    }
  }, [quiz, quizCacheKey]);

  const generateQuiz = useCallback(
    async (regenerate = false) => {
      if (!html.trim() || !title.trim()) return;
      if (!enabledTypes.tfng && !enabledTypes.mcq && !enabledTypes.gap) {
        setError(t("articleReadingQuizTypesRequired"));
        return;
      }
      const gen = ++generateGenRef.current;
      if (regenerate) {
        clearCachedArticleReadingQuiz(quizCacheKey);
        setQuiz(null);
        setAnswers({});
        setSubmitted(false);
        setResults({});
        setExplanations({});
        setScoreSummary(null);
      }
      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/ielts-reading/article-quiz", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title,
            html,
            sourceUrl: sourceUrl ?? undefined,
            locale: locale === "vi" ? "vi" : "en",
            types: enabledTypes,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          quiz?: ArticleReadingQuiz;
          error?: string;
          code?: string;
        };
        if (!res.ok || !data.quiz) {
          if (res.status === 401 || data.code === "unauthorized") {
            throw new Error("unauthorized");
          }
          if (res.status === 403 || data.code === "openai_access_denied") {
            throw new Error("openai_access_denied");
          }
          if (res.status === 429 && data.error === "insufficient_quota") {
            throw new Error("insufficient_quota");
          }
          throw new Error(data.error ?? "Failed");
        }
        if (generateGenRef.current !== gen) return;
        setQuiz(data.quiz);
        setCachedArticleReadingQuiz(quizCacheKey, data.quiz);
      } catch (e) {
        if (generateGenRef.current !== gen) return;
        const code = (e as Error)?.message;
        setError(
          code === "insufficient_quota"
            ? t("articleReadingQuizQuota")
            : code === "unauthorized"
              ? t("articleReadingQuizSignIn")
              : code === "openai_access_denied"
                ? t("articleReadingQuizAccessDenied")
                : t("articleReadingQuizError"),
        );
      } finally {
        if (generateGenRef.current === gen) setLoading(false);
      }
    },
    [enabledTypes, html, locale, quizCacheKey, sourceUrl, t, title],
  );

  const updateAnswer = useCallback((qNum: number, value: string) => {
    setAnswers((prev) => ({ ...prev, [qNum]: value }));
  }, []);

  const handleSubmit = useCallback(() => {
    if (!quiz) return;
    const filtered = filterQuizByTypes(quiz, enabledTypes);
    const scored = scoreArticleReadingQuiz(
      answers,
      filtered.correctAnswers,
      filtered.evidenceByQuestion,
    );
    setResults(indexArticleQuizResults(scored.results));
    setExplanations(scored.explanationsByQuestion);
    setScoreSummary({
      correctCount: scored.correctCount,
      totalCount: scored.totalCount,
      band: scored.band,
    });
    setSubmitted(true);
  }, [answers, enabledTypes, quiz]);

  const isCorrect = useCallback(
    (qNum: number): boolean | null => {
      if (!submitted) return null;
      const r = results[qNum];
      return r ? r.isCorrect : null;
    },
    [results, submitted],
  );

  const getCorrectAnswerText = useCallback(
    (qNum: number) => quiz?.correctAnswers[qNum],
    [quiz],
  );

  const onJumpToEvidence = useCallback(
    (quotes: string[], questionNumber?: number) => {
      const container = articleBodyRef.current;
      if (!container) return;

      if (
        scrollPassageToEvidenceQuote(container, quotes, questionNumber)
      ) {
        return;
      }

      for (const quote of quotes) {
        const needle = quote.trim();
        if (needle.length < 8) continue;
        const probe = needle.slice(0, Math.min(needle.length, 48)).toLowerCase();
        const walker = document.createTreeWalker(
          container,
          NodeFilter.SHOW_TEXT,
        );
        let node = walker.nextNode() as Text | null;
        while (node) {
          const content = node.textContent ?? "";
          const idx = content.toLowerCase().indexOf(probe);
          if (idx >= 0) {
            const range = document.createRange();
            range.setStart(node, idx);
            range.setEnd(
              node,
              Math.min(content.length, idx + Math.min(needle.length, 96)),
            );
            const rect = range.getBoundingClientRect();
            const scrollHost = passageScrollRef.current;
            if (scrollHost) {
              scrollHost.scrollTo({
                top: scrollHost.scrollTop + rect.top - scrollHost.getBoundingClientRect().top - 80,
                behavior: "smooth",
              });
            } else {
              window.scrollTo({
                top: window.scrollY + rect.top - 120,
                behavior: "smooth",
              });
            }
            return;
          }
          node = walker.nextNode() as Text | null;
        }
      }
    },
    [articleBodyRef],
  );

  const answeredCount = useMemo(
    () =>
      Object.values(answers).filter((v) => v.trim().length > 0).length,
    [answers],
  );

  const activeQuiz = useMemo(
    () => (quiz ? filterQuizByTypes(quiz, enabledTypes) : null),
    [enabledTypes, quiz],
  );

  const questionNumbers = useMemo(
    () => (activeQuiz ? collectQuestionNumbers(activeQuiz) : []),
    [activeQuiz],
  );

  const examActive = Boolean(quiz && !loading);

  useEffect(() => {
    onExamActiveChange?.(examActive);
    return () => {
      onExamActiveChange?.(false);
    };
  }, [examActive, onExamActiveChange]);

  const hasSelectedTypes =
    enabledTypes.tfng || enabledTypes.mcq || enabledTypes.gap;

  const canSubmit =
    activeQuiz != null && !submitted && answeredCount >= 1;

  return (
    <section
      className="mt-10 border-t border-zinc-200/80 pt-8 dark:border-zinc-700/80"
      aria-labelledby="article-reading-practice-heading"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2
            id="article-reading-practice-heading"
            className="inline-flex items-center gap-2 text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50"
          >
            <BookOpen className="h-5 w-5 text-sky-600 dark:text-sky-400" />
            {t("articleReadingQuizTitle")}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            {t("articleReadingQuizHint")}
          </p>
        </div>

        {quiz && !loading ? (
          <button
            type="button"
            onClick={() => void generateQuiz(true)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t("articleReadingQuizRegenerate")}
          </button>
        ) : null}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
        <span className="font-semibold text-zinc-700 dark:text-zinc-200">Types:</span>
        {(
          [
            ["tfng", "T/F/NG"],
            ["mcq", "MCQ"],
            ["gap", "Gap fill"],
          ] as const
        ).map(([k, label]) => (
          <label
            key={k}
            className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-2.5 py-1 dark:border-zinc-700 dark:bg-zinc-900"
          >
            <input
              type="checkbox"
              checked={enabledTypes[k]}
              onChange={(e) =>
                setEnabledTypes((prev) => ({ ...prev, [k]: e.target.checked }))
              }
            />
            {label}
          </label>
        ))}
      </div>

      {!quiz && !loading ? (
        <div className="mt-5">
          <button
            type="button"
            onClick={() => void generateQuiz(false)}
            disabled={!html.trim() || !hasSelectedTypes}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-sky-700 disabled:opacity-50 dark:bg-sky-500 dark:hover:bg-sky-600"
          >
            <BookOpen className="h-4 w-4" />
            {t("articleReadingQuizGenerate")}
          </button>
          {error ? (
            <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>
          ) : null}
        </div>
      ) : null}

      {loading ? (
        <div className="mt-6 flex items-center gap-2 text-sm text-zinc-500 dark:text-zinc-400">
          <Loader2 className="h-4 w-4 animate-spin" />
          {t("articleReadingQuizLoading")}
        </div>
      ) : null}

      {quiz && !loading ? (
        <div className="mt-5 flex min-h-[min(72vh,720px)] flex-col">
          <nav className="mb-2 flex shrink-0 flex-col gap-2 rounded-lg border border-zinc-200 bg-zinc-100 px-3 py-2 text-sm text-zinc-700 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 sm:px-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 truncate text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
                {t("articleReadingQuizTitle")}
                {activeQuiz
                  ? ` · ${t("articleReadingQuizProgress")
                      .replace("{n}", String(answeredCount))
                      .replace("{total}", String(activeQuiz.questionCount))}`
                  : ""}
              </p>
              {!submitted ? (
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={!canSubmit}
                  className="cursor-pointer rounded-lg bg-zinc-900 px-4 py-1.5 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                >
                  {t("articleReadingQuizCheck")}
                </button>
              ) : scoreSummary ? (
                <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-200">
                  {t("articleReadingQuizScore")
                    .replace("{correct}", String(scoreSummary.correctCount))
                    .replace("{total}", String(scoreSummary.totalCount))}
                  {scoreSummary.band != null
                    ? ` · ${t("articleReadingQuizBand").replace("{band}", String(scoreSummary.band))}`
                    : ""}
                </p>
              ) : null}
            </div>
            {!submitted && questionNumbers.length > 0 ? (
              <div className="flex flex-wrap gap-1 border-t border-zinc-200/80 pt-2 dark:border-zinc-700/80">
                {questionNumbers.map((qNum) => {
                  const answered = (answers[qNum] ?? "").trim() !== "";
                  return (
                    <button
                      key={qNum}
                      type="button"
                      onClick={() => {
                        document
                          .getElementById(`reading-answer-${qNum}`)
                          ?.scrollIntoView({ behavior: "smooth", block: "center" });
                      }}
                      className={`inline-flex h-7 min-w-7 cursor-pointer items-center justify-center rounded-md border px-1 text-xs font-medium transition hover:opacity-90 ${
                        answered
                          ? questionNavAnsweredClass
                          : questionNavUnansweredClass
                      }`}
                    >
                      {qNum}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </nav>

          <IeltsExamSectionFrame
            footer={
              submitted && scoreSummary ? (
                <div className="shrink-0 border-t border-zinc-200 px-4 py-3 dark:border-zinc-800">
                  <p className="text-xs text-emerald-800/80 dark:text-emerald-200/80">
                    {t("articleReadingQuizEvidenceHint")}
                  </p>
                </div>
              ) : undefined
            }
          >
            <ReadingExplanationProvider
              explanations={explanations}
              results={results}
            >
              <IeltsExamSplitLayout
                splitRef={splitContainerRef}
                leftWidthPct={passagePct}
                resizerAriaLabel={t("readingExamSplitResize")}
                onResizerDragStart={() => {
                  isDraggingSplitRef.current = true;
                  beginIeltsExamSplitDrag();
                }}
                leftHeader={
                  <div className="shrink-0 border-b border-zinc-200 px-4 py-2 dark:border-zinc-700">
                    <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-zinc-500 dark:text-zinc-400">
                      {t("articleReadingQuizPassageLabel")}
                    </p>
                    <p className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {title.trim() || "Article"}
                    </p>
                  </div>
                }
                leftScroll={
                  <ArticleReadBody
                    html={html}
                    bodyRef={articleBodyRef}
                    className={bodyClassName}
                    onContentReady={onContentReady}
                  />
                }
                leftScrollRef={passageScrollRef}
                leftScrollClassName="ielts-reading-passage-scroll"
                rightScroll={
                  <div className="space-y-4">
                    {activeQuiz?.blocks.map((block, blockIndex) => (
                      <ReadingBlockRenderer
                        key={`${block.type}-${blockIndex}`}
                        block={block}
                        blockIndex={blockIndex}
                        answers={answers}
                        updateAnswer={updateAnswer}
                        isCorrect={isCorrect}
                        submitted={submitted}
                        getCorrectAnswerText={getCorrectAnswerText}
                        showExplanation={submitted}
                        onJumpToEvidence={onJumpToEvidence}
                        reviewedStoragePrefix={reviewStoragePrefix}
                      />
                    ))}
                  </div>
                }
                rightScrollRef={questionsRef}
                rightScrollClassName="space-y-5 px-4 py-4 pb-5 text-base text-zinc-800 dark:text-zinc-100"
              />
            </ReadingExplanationProvider>
          </IeltsExamSectionFrame>

          {error ? (
            <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
