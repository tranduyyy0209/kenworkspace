"use client";

import type { RefObject } from "react";
import { useCallback, useMemo, useRef, useState } from "react";
import { BookOpen, LayoutGrid, Loader2, RefreshCw, X } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { IeltsExamSplitLayout, IELTS_EXAM_SPLIT_DEFAULT_PCT } from "@/components/ielts/IeltsExamSplitLayout";
import { ReadingBlockRenderer } from "@/components/reading/ReadingBlockRenderer";
import { ReadingExplanationProvider } from "@/components/reading/ReadingExplanationContext";
import type { ArticleReadingQuiz } from "@/lib/article-reading-quiz-api";
import { buildArticlePassageText, htmlToArticleParagraphs } from "@/lib/article-reading-quiz-api";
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

export function ArticleReadingPractice({
  cacheKey,
  title,
  html,
  sourceUrl,
  articleBodyRef,
}: Props) {
  const { t, locale } = useI18n();
  const [quiz, setQuiz] = useState<ArticleReadingQuiz | null>(() => {
    const cached = getCachedArticleReadingQuiz(cacheKey);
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
  const [examOpen, setExamOpen] = useState(false);

  const passageText = useMemo(() => {
    const paras = htmlToArticleParagraphs(html);
    return buildArticlePassageText(paras);
  }, [html]);

  const generateQuiz = useCallback(
    async (regenerate = false) => {
      if (!html.trim() || !title.trim()) return;
      const gen = ++generateGenRef.current;
      if (regenerate) {
        clearCachedArticleReadingQuiz(cacheKey);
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
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          quiz?: ArticleReadingQuiz;
          error?: string;
        };
        if (!res.ok || !data.quiz) {
          if (res.status === 429 && data.error === "insufficient_quota") {
            throw new Error("insufficient_quota");
          }
          throw new Error(data.error ?? "Failed");
        }
        if (generateGenRef.current !== gen) return;
        setQuiz(data.quiz);
        setCachedArticleReadingQuiz(cacheKey, data.quiz);
      } catch (e) {
        if (generateGenRef.current !== gen) return;
        setError(
          (e as Error)?.message === "insufficient_quota"
            ? t("articleReadingQuizQuota")
            : t("articleReadingQuizError"),
        );
      } finally {
        if (generateGenRef.current === gen) setLoading(false);
      }
    },
    [cacheKey, html, locale, sourceUrl, t, title],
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
            window.scrollTo({
              top: window.scrollY + rect.top - 120,
              behavior: "smooth",
            });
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

  const canSubmit =
    activeQuiz != null &&
    !submitted &&
    answeredCount >= Math.min(activeQuiz.questionCount, 3);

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
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setExamOpen(true)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Exam view
            </button>
            <button
              type="button"
              onClick={() => void generateQuiz(true)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {t("articleReadingQuizRegenerate")}
            </button>
          </div>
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
            disabled={!html.trim()}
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
        <div className="mt-6 space-y-4">
          <ReadingExplanationProvider
            explanations={explanations}
            results={results}
          >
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
          </ReadingExplanationProvider>

          {!submitted ? (
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleSubmit}
                disabled={!canSubmit}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 dark:bg-emerald-500 dark:hover:bg-emerald-600"
              >
                {t("articleReadingQuizCheck")}
              </button>
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                {t("articleReadingQuizProgress")
                  .replace("{n}", String(answeredCount))
                  .replace("{total}", String(activeQuiz?.questionCount ?? quiz.questionCount))}
              </span>
            </div>
          ) : scoreSummary ? (
            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-4 py-3 dark:border-emerald-900/50 dark:bg-emerald-950/30">
              <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-100">
                {t("articleReadingQuizScore")
                  .replace("{correct}", String(scoreSummary.correctCount))
                  .replace("{total}", String(scoreSummary.totalCount))}
                {scoreSummary.band != null
                  ? ` · ${t("articleReadingQuizBand").replace("{band}", String(scoreSummary.band))}`
                  : ""}
              </p>
              <p className="mt-1 text-xs text-emerald-800/80 dark:text-emerald-200/80">
                {t("articleReadingQuizEvidenceHint")}
              </p>
            </div>
          ) : null}

          {error ? (
            <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
          ) : null}
        </div>
      ) : null}

      {examOpen && activeQuiz ? (
        <ArticleReadingExamModal
          title={title}
          passageText={passageText}
          quiz={activeQuiz}
          answers={answers}
          updateAnswer={updateAnswer}
          isCorrect={isCorrect}
          submitted={submitted}
          getCorrectAnswerText={getCorrectAnswerText}
          explanations={explanations}
          results={results}
          onClose={() => setExamOpen(false)}
        />
      ) : null}
    </section>
  );
}

function ArticleReadingExamModal({
  title,
  passageText,
  quiz,
  answers,
  updateAnswer,
  isCorrect,
  submitted,
  getCorrectAnswerText,
  explanations,
  results,
  onClose,
}: {
  title: string;
  passageText: string;
  quiz: ArticleReadingQuiz;
  answers: Record<number, string>;
  updateAnswer: (qNum: number, value: string) => void;
  isCorrect: (qNum: number) => boolean | null;
  submitted: boolean;
  getCorrectAnswerText: (qNum: number) => string | string[] | undefined;
  explanations: Record<number, ParsedExplanation>;
  results: Record<number, ReadingQuestionResult>;
  onClose: () => void;
}) {
  const passageRef = useRef<HTMLDivElement | null>(null);

  const onJumpToEvidence = useCallback((quotes: string[], questionNumber?: number) => {
    scrollPassageToEvidenceQuote(passageRef.current, quotes, questionNumber);
  }, []);

  return (
    <div className="fixed inset-0 z-[70] bg-black/50 p-2 sm:p-6">
      <div className="mx-auto flex h-[min(92vh,920px)] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-950">
        <div className="flex items-center justify-between gap-3 border-b border-zinc-200 px-4 py-3 dark:border-zinc-700">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {title.trim() || "Article"}
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Exam view · {quiz.questionCount} questions
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
            Close
          </button>
        </div>

        <div className="min-h-0 flex-1">
          <IeltsExamSplitLayout
            leftWidthPct={IELTS_EXAM_SPLIT_DEFAULT_PCT}
            leftScrollRef={passageRef}
            leftScroll={
              <div className="space-y-4 text-[15px] leading-7 text-zinc-900 dark:text-zinc-100">
                {passageText
                  .split(/\n{2,}/)
                  .map((p) => p.trim())
                  .filter(Boolean)
                  .map((p, idx) => (
                    <p key={idx} className="whitespace-pre-line">
                      {p}
                    </p>
                  ))}
              </div>
            }
            rightScrollRef={undefined}
            rightScroll={
              <ReadingExplanationProvider explanations={explanations} results={results}>
                <div className="space-y-4">
                  {quiz.blocks.map((block, blockIndex) => (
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
                      reviewedStoragePrefix="article-reading-exam"
                    />
                  ))}
                </div>
              </ReadingExplanationProvider>
            }
          />
        </div>
      </div>
    </div>
  );
}
