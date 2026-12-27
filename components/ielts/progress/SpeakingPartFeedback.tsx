"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import { authFetch } from "@/lib/auth-context";
import { scoreMockQuestionsWithProgress } from "@/lib/ielts-speaking-exam-machine";
import {
  averageCriteriaBandsFromFeedbacks,
  formatIeltsBand,
  wholePartCriteria,
  type SpeakingFeedbackResult,
  type SpeakingPart,
} from "@/lib/ielts-speaking-feedback";
import { isSpeakingAnswerScoring, logSpeakingMistakes, recordSpeakingResult } from "@/lib/ielts-speaking-score-job";
import type { SpeakingPartQuestionResult, SpeakingPartResult } from "@/lib/speaking-part-result";
import { btnSecondary } from "@/components/ielts/mistakes/mistake-ui";
import { useProgressT } from "@/components/ielts/progress/progress-i18n";

const CRITERIA: [keyof SpeakingFeedbackResult["criteria"], string][] = [
  ["fluency_coherence", "Fluency"],
  ["lexical_resource", "Vocabulary"],
  ["grammatical_range", "Grammar"],
  ["pronunciation", "Pronunciation"],
];

function Fix({ edit }: { edit: SpeakingFeedbackResult["edits"][number] }) {
  return (
    <>
      {edit.quote ? <span className="text-rose-700 dark:text-rose-300">{edit.quote}</span> : edit.issue}
      <span className="text-zinc-400"> → </span>
      <span className="text-emerald-700 dark:text-emerald-300">{edit.suggestion}</span>
    </>
  );
}

function QuestionRow({ q }: { q: SpeakingPartQuestionResult }) {
  const { t } = useProgressT();
  const [open, setOpen] = useState(false);
  const fb = q.feedback;
  // Part 2 is a whole cue card: its first line names the topic.
  const title = q.questionText.split("\n")[0];
  return (
    <li className="py-2">
      <button
        type="button"
        disabled={!fb}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-start gap-2 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-medium text-zinc-800 dark:text-zinc-100">{title}</span>
          {!open && fb?.edits[0] ? (
            <span className="mt-0.5 block text-xs leading-relaxed">
              <Fix edit={fb.edits[0]} />
            </span>
          ) : null}
          {!fb || q.unscored ? (
            <span className="mt-0.5 block text-xs text-zinc-500 dark:text-zinc-400">
              {t(q.unclear ? "answerUnclear" : q.unscored ? "answerUnscored" : "answerMissing")}
            </span>
          ) : null}
        </span>
        {fb ? (
          <ChevronDown className={`mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400 transition ${open ? "rotate-180" : ""}`} aria-hidden />
        ) : null}
      </button>
      {open && fb ? (
        <div className="mt-2 space-y-2 text-xs leading-relaxed text-zinc-700 dark:text-zinc-200">
          <p>
            <span className="font-semibold">{t("yourAnswer")}</span> {q.answer}
          </p>
          {fb.edits.length ? (
            <ul className="space-y-1.5">
              {fb.edits.map((e, i) => (
                <li key={i}>
                  <Fix edit={e} />
                  {e.quote && e.issue ? <span className="block text-zinc-500 dark:text-zinc-400">{e.issue}</span> : null}
                </li>
              ))}
            </ul>
          ) : null}
          {fb.improved_answer ? (
            <p className="whitespace-pre-line">
              <span className="font-semibold">{t("betterAnswer")}</span> {fb.improved_answer}
            </p>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/** The answers of one Speaking part with their scores, inside the Progress popover. */
export function SpeakingPartFeedback({
  setId,
  testId,
  part,
  onScored,
}: {
  setId: string;
  testId: string;
  part: SpeakingPart;
  /** Unscored answers were scored from here: the part's new band. */
  onScored: (band: number | null) => void;
}) {
  const { t, locale } = useProgressT();
  const [data, setData] = useState<SpeakingPartResult | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [scoring, setScoring] = useState<{ done: number; total: number } | null>(null);
  const [scoreFailed, setScoreFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await authFetch(`/api/ielts-checklist/speaking?${new URLSearchParams({ setId, testId, part })}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setData((await res.json()) as SpeakingPartResult);
      setState("ready");
    } catch {
      setState("failed");
    }
  }, [setId, testId, part]);

  useEffect(() => {
    void load();
  }, [load]);

  // Answers still being scored after leaving the exam are not offered again.
  const unscored = data?.questions.filter((q) => q.unscored && !isSpeakingAnswerScoring(q.questionId)) ?? [];

  const score = async () => {
    setScoreFailed(false);
    setScoring({ done: 0, total: unscored.length });
    try {
      // No answer text sent: the server scores the saved one.
      const result = await scoreMockQuestionsWithProgress(
        unscored.map((q, i) => ({
          questionId: q.questionId,
          questionText: q.questionText,
          part,
          progressLabel: `Part ${part} · ${i + 1}`,
        })),
        locale === "vi" ? "vi" : "en",
        (done, total) => setScoring({ done, total }),
      );
      if (result.questions.some((q) => q.overall_band == null)) setScoreFailed(true);
      const [entry] = await recordSpeakingResult(result, { finished: true, daily: false });
      if (entry) onScored(entry.band);
      void logSpeakingMistakes(result);
      await load();
    } finally {
      setScoring(null);
    }
  };

  if (state === "loading") return <Loader2 className="h-4 w-4 animate-spin text-zinc-400" aria-label={t("loading")} />;
  if (state === "failed") return <p className="text-xs text-rose-600 dark:text-rose-400">{t("feedbackFailed")}</p>;
  if (!data?.questions.some((q) => q.feedback || q.unscored || q.unclear)) return null;

  const feedbacks = data.questions.flatMap((q) => (q.feedback ? [q.feedback] : []));
  const bands = averageCriteriaBandsFromFeedbacks(feedbacks);
  // Parts scored before the whole-part examiner have a comment per answer, none for the part.
  const comments = wholePartCriteria(feedbacks);

  return (
    <div>
      {bands ? (
        <ul className="mb-2 space-y-1.5 rounded-lg bg-zinc-50 px-3 py-2 text-xs leading-relaxed text-zinc-700 dark:bg-zinc-800/50 dark:text-zinc-200">
          {CRITERIA.map(([key, label]) => (
            <li key={key}>
              <span className="font-semibold">
                {label} {formatIeltsBand(bands[key])}
              </span>{" "}
              {comments?.[key].summary}
            </li>
          ))}
        </ul>
      ) : null}
      {unscored.length > 0 ? (
        <button type="button" className={`${btnSecondary} mb-1`} disabled={scoring != null} onClick={() => void score()}>
          {scoring ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
          {scoring ? t("scoringNow", scoring) : t("scoreAnswers", { n: unscored.length })}
        </button>
      ) : null}
      {scoreFailed ? <p className="text-xs text-rose-600 dark:text-rose-400">{t("scoreFailed")}</p> : null}
      <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
        {data.questions.map((q) => (
          <QuestionRow key={q.questionId} q={q} />
        ))}
      </ul>
    </div>
  );
}
