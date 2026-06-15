"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  addPracticeAttempt,
  getAllQuestionsByPart,
  getPracticeRecord,
  getTopics,
  type SpeakingPart,
  type SpeakingQuestionWithTopic,
  type Topic,
} from "@/lib/ielts-speaking-storage";
import { IeltsPracticePageShell } from "@/components/ielts/IeltsPracticePageShell";
import { SpeakingExamRunner } from "@/components/ielts-speaking/exam-runner";
import { SpeakingCustomExamBuilder } from "@/components/ielts-speaking/SpeakingCustomExamBuilder";
import { PracticeModal } from "@/components/ielts-speaking/practice-modal";
import {
  clampExamPartCount,
  generateSpeakingCustomExam,
  SPEAKING_EXAM_DEFAULTS,
  speakingExamPoolStats,
  type SpeakingCustomExamConfig,
  type SpeakingGeneratedExam,
} from "@/lib/speaking-custom-exam";
import { ArrowLeft, FileText, Mic, Timer, X } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";

const PARTS: { id: SpeakingPart; label: string }[] = [
  { id: "1", label: "Part 1" },
  { id: "2", label: "Part 2" },
  { id: "3", label: "Part 3" },
];

export default function IeltsExamPage() {
  const { t, locale } = useI18n();
  const [topics, setTopics] = useState<Topic[]>([]);
  const [questionCounts, setQuestionCounts] = useState<Record<string, number>>({});
  const [part1, setPart1] = useState<SpeakingQuestionWithTopic[]>([]);
  const [part2, setPart2] = useState<SpeakingQuestionWithTopic[]>([]);
  const [part3, setPart3] = useState<SpeakingQuestionWithTopic[]>([]);
  const [loading, setLoading] = useState(true);
  const [examConfig, setExamConfig] = useState<SpeakingCustomExamConfig>({
    topicIds: [],
    part1Count: SPEAKING_EXAM_DEFAULTS.part1Count,
    part3Count: SPEAKING_EXAM_DEFAULTS.part3Count,
  });
  const [practiceQuestion, setPracticeQuestion] =
    useState<SpeakingQuestionWithTopic | null>(null);
  const [examPopupOpen, setExamPopupOpen] = useState(false);
  const [continuousExamOpen, setContinuousExamOpen] = useState(false);
  const [generatedExam, setGeneratedExam] = useState<SpeakingGeneratedExam | null>(
    null,
  );
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewScores, setReviewScores] = useState<
    Record<string, { score?: number; feedback?: string; answer?: string }>
  >({});
  const [reviewLoading, setReviewLoading] = useState(false);

  const pool = useMemo(
    () => ({ part1, part2, part3 }),
    [part1, part2, part3],
  );

  const buildExam = useCallback((): SpeakingGeneratedExam => {
    const stats = speakingExamPoolStats(pool, examConfig.topicIds);
    const config: SpeakingCustomExamConfig = {
      topicIds: examConfig.topicIds,
      part1Count: clampExamPartCount(examConfig.part1Count, stats.part1),
      part3Count: clampExamPartCount(examConfig.part3Count, stats.part3),
    };
    return generateSpeakingCustomExam(pool, config);
  }, [pool, examConfig]);

  function openExamPopup() {
    setGeneratedExam(buildExam());
    setExamPopupOpen(true);
    setContinuousExamOpen(false);
    setReviewOpen(false);
    setReviewScores({});
  }

  function openContinuousExam() {
    setGeneratedExam(buildExam());
    setContinuousExamOpen(true);
    setExamPopupOpen(false);
    setReviewOpen(false);
    setReviewScores({});
  }

  const openPractice = useCallback((q: SpeakingQuestionWithTopic) => {
    setPracticeQuestion(q);
  }, []);

  async function openReviewAndScore() {
    if (!generatedExam) return;
    setReviewLoading(true);
    setReviewOpen(true);
    const allQuestions: SpeakingQuestionWithTopic[] = [
      ...generatedExam.part1,
      ...generatedExam.part2,
      ...generatedExam.part3,
    ];
    const next: Record<
      string,
      { score?: number; feedback?: string; answer?: string }
    > = {};
    for (const q of allQuestions) {
      try {
        const data = await getPracticeRecord(q.id);
        const answer = (data.draft ?? "").trim();
        const audioPath = data.meta?.lastAudioPath;
        if (answer && audioPath) {
          const res = await fetch("/api/ielts-speak-feedback", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              audioPath,
              questionId: q.id,
              question: q.text,
              part: q.part,
              topicName: q.topicName,
              transcript: answer,
              locale: locale === "vi" ? "vi" : "en",
            }),
          });
          const result = await res.json();
          if (res.ok && result?.feedback) {
            const band = result.feedback.overall_band ?? 0;
            await addPracticeAttempt(q.id, {
              answer,
              overall_band: band,
              score: band,
              feedbackDetail: result.feedback,
              shareId: result.shareId,
              audioPath,
              fluency: result.fluency,
              practicedAt: new Date().toISOString(),
            });
            next[q.id] = {
              score: band,
              feedback: `Band ${band}`,
              answer,
            };
          }
        }
      } catch {
        /* ignore */
      }
    }
    for (const q of allQuestions) {
      if (next[q.id]) continue;
      try {
        const data = await getPracticeRecord(q.id);
        const last = data.history?.[0];
        if (last) {
          next[q.id] = {
            score: last.overall_band ?? last.score,
            feedback: last.feedback,
            answer: last.answer,
          };
        }
      } catch {
        /* ignore */
      }
    }
    setReviewScores(next);
    setReviewLoading(false);
  }

  async function refresh() {
    setLoading(true);
    try {
      const [topicList, countMap, data] = await Promise.all([
        getTopics(),
        fetch("/api/ielts/question-counts").then((r) => (r.ok ? r.json() : {})),
        getAllQuestionsByPart(),
      ]);
      setTopics(topicList);
      setQuestionCounts(countMap ?? {});
      setPart1(data.part1);
      setPart2(data.part2);
      setPart3(data.part3);
      setExamConfig((prev) => ({
        ...prev,
        topicIds:
          prev.topicIds.length > 0
            ? prev.topicIds.filter((id) =>
                topicList.some((topic) => topic.id === id),
              )
            : topicList.map((topic) => topic.id),
      }));
    } catch {
      setTopics([]);
      setQuestionCounts({});
      setPart1([]);
      setPart2([]);
      setPart3([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  const total = part1.length + part2.length + part3.length;

  return (
    <IeltsPracticePageShell className="space-y-6">
      {continuousExamOpen && generatedExam ? (
        <SpeakingExamRunner
          exam={generatedExam}
          onExit={() => {
            setContinuousExamOpen(false);
            setGeneratedExam(null);
          }}
          onComplete={() => {
            void refresh();
          }}
        />
      ) : null}

      {practiceQuestion ? (
        <PracticeModal
          question={practiceQuestion}
          topicName={practiceQuestion.topicName}
          onClose={() => setPracticeQuestion(null)}
          examMode={examPopupOpen}
        />
      ) : null}

      <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <Link
          href="/ielts/speaking"
          className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          <ArrowLeft className="h-4 w-4" />
          {t("speakingHubBackToHub")}
        </Link>
        <div className="flex items-center gap-2">
          <Mic className="h-6 w-6 text-zinc-600 dark:text-zinc-400" />
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            {t("examPageTitle")}
          </h1>
        </div>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          {t("examPageDesc")}
        </p>
      </section>

      {loading ? (
        <p className="text-sm text-zinc-500">{t("loadingDots")}</p>
      ) : (
        <SpeakingCustomExamBuilder
          topics={topics}
          questionCounts={questionCounts}
          pool={pool}
          config={examConfig}
          onConfigChange={setExamConfig}
          onStartContinuous={openContinuousExam}
          onStartManual={openExamPopup}
          disabled={total === 0}
        />
      )}

      {loading ? null : total === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50/50 py-8 text-center text-sm text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800/50 dark:text-zinc-400">
          {t("noQuestionsAddFirst")}
        </p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {PARTS.map(({ id, label }) => {
            const questions =
              id === "1" ? part1 : id === "2" ? part2 : part3;
            return (
              <section
                key={id}
                className="flex flex-col rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
              >
                <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  {label}
                </h2>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  {questions.length === 1
                    ? t("questionSingular")
                    : t("questionPlural").replace(
                        "{n}",
                        String(questions.length),
                      )}
                </p>
                <ul className="mt-3 space-y-2">
                  {questions.length === 0 ? (
                    <li className="rounded-lg border border-dashed border-zinc-300 bg-zinc-50/50 py-4 text-center text-sm text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800/50 dark:text-zinc-400">
                      {t("noQuestionsInPart")}
                    </li>
                  ) : (
                    questions.map((q) => (
                      <li
                        key={q.id}
                        className="flex items-start gap-2 rounded-xl border border-zinc-200 bg-white p-3 shadow-sm dark:border-zinc-700 dark:bg-zinc-900"
                      >
                        <button
                          type="button"
                          onClick={() => setPracticeQuestion(q)}
                          className="min-w-0 flex-1 cursor-pointer rounded-lg text-left text-sm leading-relaxed text-zinc-800 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                        >
                          {q.text}
                        </button>
                        {q.topicName ? (
                          <span className="shrink-0 rounded bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                            {q.topicName}
                          </span>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => setPracticeQuestion(q)}
                          className="shrink-0 rounded-lg p-1.5 text-zinc-400 hover:bg-emerald-50 hover:text-emerald-600 dark:hover:bg-emerald-950 dark:hover:text-emerald-400"
                          title={t("speakingPracticePerQuestionHint")}
                          aria-label={t("speakingPracticePerQuestionHint")}
                        >
                          <Mic className="h-4 w-4" />
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      {examPopupOpen && generatedExam ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => setExamPopupOpen(false)}
            aria-hidden
          />
          <div
            className="relative z-10 max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                {t("mockExamTitle")}
              </h3>
              <button
                type="button"
                onClick={() => setExamPopupOpen(false)}
                className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-300"
                aria-label={t("ariaClose")}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              {t("mockExamDesc")}
            </p>

            <div className="mt-6 space-y-6">
              <div>
                <h4 className="font-semibold text-zinc-900 dark:text-zinc-100">
                  Part 1
                </h4>
                <ul className="mt-2 space-y-2">
                  {generatedExam.part1.length === 0 ? (
                    <li className="text-sm text-zinc-500 dark:text-zinc-400">
                      {t("noPartQuestionsInPool").replace("{n}", "1")}
                    </li>
                  ) : (
                    generatedExam.part1.map((q, i) => (
                      <li
                        key={q.id}
                        className="flex items-start gap-2 rounded-lg border border-zinc-200 bg-zinc-50/50 p-3 dark:border-zinc-700 dark:bg-zinc-800/50"
                      >
                        <span className="shrink-0 text-xs font-medium text-zinc-400 dark:text-zinc-500">
                          {i + 1}.
                        </span>
                        <button
                          type="button"
                          onClick={() => openPractice(q)}
                          className="min-w-0 flex-1 cursor-pointer text-left text-sm text-zinc-800 hover:underline dark:text-zinc-200"
                        >
                          {q.text}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openPractice(q);
                          }}
                          className="shrink-0 cursor-pointer rounded p-1.5 text-zinc-400 hover:bg-emerald-50 hover:text-emerald-600 dark:hover:bg-emerald-950 dark:hover:text-emerald-400"
                          aria-label={t("speakingPracticePerQuestionHint")}
                        >
                          <Mic className="h-4 w-4" />
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              </div>

              <div>
                <h4 className="font-semibold text-zinc-900 dark:text-zinc-100">
                  Part 2 (Cue card)
                </h4>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  1 min preparation + 2 min speaking
                </p>
                {generatedExam.part2.length === 0 ? (
                  <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
                    {t("noPartQuestionsInPool").replace("{n}", "2")}
                  </p>
                ) : (
                  generatedExam.part2.map((q) => (
                    <div key={q.id} className="mt-2 space-y-2">
                      <div className="flex items-start gap-2 rounded-lg border border-zinc-200 bg-zinc-50/50 p-3 dark:border-zinc-700 dark:bg-zinc-800/50">
                        <button
                          type="button"
                          onClick={() => openPractice(q)}
                          className="min-w-0 flex-1 cursor-pointer text-left text-sm text-zinc-800 hover:underline dark:text-zinc-200"
                        >
                          {q.text}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openPractice(q);
                          }}
                          className="shrink-0 cursor-pointer rounded p-1.5 text-zinc-400 hover:bg-emerald-50 hover:text-emerald-600 dark:hover:bg-emerald-950 dark:hover:text-emerald-400"
                          aria-label={t("speakingPracticePerQuestionHint")}
                        >
                          <Mic className="h-4 w-4" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openPractice(q);
                        }}
                        className="inline-flex cursor-pointer items-center gap-2 rounded-lg border-2 border-amber-200 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800 transition hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-900/50"
                      >
                        <Timer className="h-4 w-4" />
                        {t("startPart2Timer")}
                      </button>
                    </div>
                  ))
                )}
              </div>

              <div>
                <h4 className="font-semibold text-zinc-900 dark:text-zinc-100">
                  Part 3
                </h4>
                <ul className="mt-2 space-y-2">
                  {generatedExam.part3.length === 0 ? (
                    <li className="text-sm text-zinc-500 dark:text-zinc-400">
                      {t("noPartQuestionsInPool").replace("{n}", "3")}
                    </li>
                  ) : (
                    generatedExam.part3.map((q, i) => (
                      <li
                        key={q.id}
                        className="flex items-start gap-2 rounded-lg border border-zinc-200 bg-zinc-50/50 p-3 dark:border-zinc-700 dark:bg-zinc-800/50"
                      >
                        <span className="shrink-0 text-xs font-medium text-zinc-400 dark:text-zinc-500">
                          {i + 1}.
                        </span>
                        <button
                          type="button"
                          onClick={() => openPractice(q)}
                          className="min-w-0 flex-1 cursor-pointer text-left text-sm text-zinc-800 hover:underline dark:text-zinc-200"
                        >
                          {q.text}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openPractice(q);
                          }}
                          className="shrink-0 cursor-pointer rounded p-1.5 text-zinc-400 hover:bg-emerald-50 hover:text-emerald-600 dark:hover:bg-emerald-950 dark:hover:text-emerald-400"
                          aria-label={t("speakingPracticePerQuestionHint")}
                        >
                          <Mic className="h-4 w-4" />
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => void openReviewAndScore()}
                disabled={reviewLoading}
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
              >
                <FileText className="h-4 w-4" />
                {reviewLoading ? t("loadingDots") : t("reviewAndOverallScore")}
              </button>
              <button
                type="button"
                onClick={() => setExamPopupOpen(false)}
                className="rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
              >
                {t("close")}
              </button>
            </div>

            {reviewOpen ? (
              <div className="mt-6 rounded-xl border border-zinc-200 bg-zinc-50/80 p-4 dark:border-zinc-700 dark:bg-zinc-800/80">
                <h4 className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {t("reviewScoresTitle")}
                </h4>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  {t("latestScoreDesc")}
                </p>
                {(() => {
                  const scores = [
                    ...generatedExam.part1,
                    ...generatedExam.part2,
                    ...generatedExam.part3,
                  ]
                    .map((q) => reviewScores[q.id]?.score)
                    .filter((s): s is number => s != null && typeof s === "number");
                  const overall = scores.length
                    ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1)
                    : null;
                  return (
                    <p className="mt-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {overall != null
                        ? t("overallBand").replace("{n}", overall)
                        : t("overallNotScored")}
                    </p>
                  );
                })()}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </IeltsPracticePageShell>
  );
}
