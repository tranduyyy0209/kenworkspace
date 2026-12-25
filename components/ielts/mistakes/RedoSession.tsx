"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Loader2, RotateCcw } from "lucide-react";
import { toast } from "react-toastify";
import { authFetch } from "@/lib/auth-context";
import { REDO_DAILY_LIMIT, nextRedoState } from "@/lib/ielts-mistakes/schedule";
import type { RedoQuestion } from "@/lib/ielts-mistakes/question-types";
import { formatMistakeWhere, type IeltsMistake } from "@/lib/ielts-mistakes/types";
import { RedoQuestionCard, type RedoResult } from "@/components/ielts/mistakes/RedoQuestionCard";
import { RedoStudyTools } from "@/components/ielts/mistakes/RedoStudyTools";
import {
  CategoryChip,
  ModalShell,
  btnGhost,
  btnPrimary,
  btnSecondary,
} from "@/components/ielts/mistakes/mistake-ui";
import { useMistakesT } from "@/components/ielts/mistakes/mistakes-i18n";

type Props = {
  /** Mistakes to redo, in order (the page passes today's due list, or one chosen mistake). */
  items: IeltsMistake[];
  onRecord: (id: string, correct: boolean | "skip") => Promise<unknown>;
  onClose: () => void;
};

type Loaded = { status: "loading" } | { status: "error"; code: string } | { status: "ready"; questions: RedoQuestion[] };

export function RedoSession({ items, onRecord, onClose }: Props) {
  // Freeze the list when the session starts: recording a result changes the parent's due list.
  const { t, due, errorText } = useMistakesT();
  const [queue] = useState(() => items.slice(0, REDO_DAILY_LIMIT));
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const [results, setResults] = useState<Record<number, RedoResult>>({});
  const [override, setOverride] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [tally, setTally] = useState({ right: 0, wrong: 0 });

  const current = queue[index] ?? null;

  useEffect(() => {
    if (!current) return;
    let cancelled = false;
    setLoaded({ status: "loading" });
    setResults({});
    setOverride(null);
    const q = new URLSearchParams({
      skill: current.skill,
      setId: current.setId ?? "",
      testId: current.testId ?? "",
      q: current.questionNumbers.join(","),
    });
    authFetch(`/api/ielts-mistakes/question?${q}`)
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as { questions?: RedoQuestion[]; code?: string };
        if (cancelled) return;
        if (!res.ok || !data.questions?.length) {
          setLoaded({ status: "error", code: data.code ?? "" });
          return;
        }
        setLoaded({ status: "ready", questions: data.questions });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ status: "error", code: "" });
      });
    return () => {
      cancelled = true;
    };
  }, [current]);

  const questions = loaded.status === "ready" ? loaded.questions : [];
  const allAnswered = questions.length > 0 && questions.every((q) => results[q.questionNumber]);
  const autoCorrect = allAnswered && questions.every((q) => results[q.questionNumber]?.correct);
  const finalCorrect = override ?? autoCorrect;

  const preview = useMemo(
    () => (current ? nextRedoState(current.redoStage, finalCorrect) : null),
    [current, finalCorrect],
  );

  /** Closing after answering still saves the answer. */
  const close = async () => {
    if (current && allAnswered && !saving) {
      setSaving(true);
      await onRecord(current.id, finalCorrect).catch(() => undefined);
    }
    onClose();
  };

  // Results are saved in the background: the next question never waits for them.
  const skip = () => {
    if (!current) return;
    void onRecord(current.id, "skip").catch(() => undefined);
    setIndex((i) => i + 1);
  };

  const next = (record: boolean) => {
    if (!current) return;
    if (record) {
      const correct = finalCorrect;
      setTally((t) => ({ right: t.right + (correct ? 1 : 0), wrong: t.wrong + (correct ? 0 : 1) }));
      onRecord(current.id, correct).catch((e) => toast.error(errorText(e, "saveResultFailed")));
    }
    setIndex((i) => i + 1);
  };

  if (!current) {
    return (
      <ModalShell title={t("redoTitle")} onClose={onClose}>
        <div className="py-6 text-center">
          <p className="text-lg font-bold text-zinc-900 dark:text-zinc-50">{t("doneToday")}</p>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">
            {t("redoTally", { right: tally.right, wrong: tally.wrong })}
          </p>
          <p className="mx-auto mt-3 max-w-sm text-xs text-zinc-500 dark:text-zinc-400">{t("redoDoneHint")}</p>
          <button type="button" className={`${btnPrimary} mt-5`} onClick={onClose}>
            {t("close")}
          </button>
        </div>
      </ModalShell>
    );
  }

  return (
    <ModalShell
      wide
      onClose={() => void close()}
      title={
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>
            {t("redoTitle")} · {index + 1}/{queue.length}
          </span>
          <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">{formatMistakeWhere(current)}</span>
        </span>
      }
      footer={
        <>
          <button type="button" className={`${btnGhost} mr-auto`} onClick={skip} disabled={saving}>
            {t("skip")}
          </button>
          {allAnswered || loaded.status === "error" ? (
            <button
              type="button"
              className={btnPrimary}
              onClick={() => void next(loaded.status !== "error")}
              disabled={saving}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
              {index + 1 < queue.length ? t("nextQuestion") : t("finish")}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </button>
          ) : null}
        </>
      }
    >
      {loaded.status === "loading" ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-zinc-500">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {t("loadingQuestion")}
        </div>
      ) : loaded.status === "error" ? (
        <p className="py-10 text-center text-sm text-zinc-500">{errorText(loaded.code, "err_question_load_failed")}</p>
      ) : (
        <div className="space-y-6">
          <RedoStudyTools key={current.id}>
            <div className="space-y-6">
              {questions.map((q) => (
                <RedoQuestionCard
                  key={q.questionNumber}
                  question={q}
                  onAnswered={(r) => setResults((prev) => ({ ...prev, [q.questionNumber]: r }))}
                />
              ))}
            </div>
          </RedoStudyTools>

          {allAnswered ? (
            <div className="space-y-3 rounded-xl border border-rose-100 bg-rose-50/60 p-3 dark:border-rose-500/20 dark:bg-rose-500/5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-rose-800 dark:text-rose-200">{t("lastTimeWrongBecause")}</span>
                <CategoryChip category={current.category} />
              </div>
              {current.note ? (
                <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-200">{current.note}</p>
              ) : null}
              {current.fix ? (
                <p className="text-sm leading-relaxed text-zinc-800 dark:text-zinc-100">
                  <span className="font-semibold">{t("howToFix")}</span>
                  {current.fix}
                </p>
              ) : null}
              <div className="flex flex-wrap items-center gap-2 border-t border-rose-100 pt-2 text-xs text-zinc-600 dark:border-rose-500/20 dark:text-zinc-300">
                <span>
                  {finalCorrect ? t("countsAsRight") : t("countsAsWrong")}
                  {preview
                    ? preview.dueAt
                      ? t("seeAgain", { when: due(preview.dueAt) })
                      : t("nowMastered")
                    : ""}
                </span>
                {autoCorrect ? (
                  override === false ? (
                    <button type="button" className={btnGhost} onClick={() => setOverride(null)}>
                      <RotateCcw className="h-3 w-3" aria-hidden /> {t("countsAsRight")}
                    </button>
                  ) : (
                    <button type="button" className={btnGhost} onClick={() => setOverride(false)}>
                      {t("iGuessed")}
                    </button>
                  )
                ) : override === true ? (
                  <button type="button" className={btnGhost} onClick={() => setOverride(null)}>
                    <RotateCcw className="h-3 w-3" aria-hidden /> {t("countsAsWrong")}
                  </button>
                ) : (
                  <button type="button" className={btnSecondary} onClick={() => setOverride(true)}>
                    {t("myAnswerIsRight")}
                  </button>
                )}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </ModalShell>
  );
}
