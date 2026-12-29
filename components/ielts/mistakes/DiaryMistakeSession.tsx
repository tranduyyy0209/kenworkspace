"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Eye, Lightbulb, Loader2, X } from "lucide-react";
import { toast } from "react-toastify";
import {
  DIARY_MISTAKE_DONE_STREAK,
  firstLetters,
  isDiaryAnswerRight,
  locatePhrase,
  type DiaryMistake,
} from "@/lib/diary-mistakes/shared";
import { AutoTextarea, ModalShell, btnPrimary, btnSecondary } from "@/components/ielts/mistakes/mistake-ui";
import { countBefore, type DayResults } from "@/components/ielts/mistakes/day-results";
import { useMistakesT } from "@/components/ielts/mistakes/mistakes-i18n";

/**
 * ask: fix the phrase, no help · right: correct at the first try ·
 * retype: it was wrong, the answer must be typed before going on · retyped: done.
 */
type Step = "ask" | "right" | "retype" | "retyped";

/** The diary sentence with the wrong phrase marked, or replaced by the right one. */
function DiarySentence({ item, fixed }: { item: DiaryMistake; fixed: string }) {
  const at = locatePhrase(item.sentence, item.wrote);
  const mark = fixed ? (
    <mark className="rounded bg-emerald-100 px-1 font-semibold text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-100">
      {fixed}
    </mark>
  ) : (
    <mark className="rounded bg-rose-100 px-1 font-semibold text-rose-800 underline decoration-rose-400 decoration-wavy underline-offset-4 dark:bg-rose-500/20 dark:text-rose-100">
      {at ? item.sentence.slice(at.start, at.end) : item.wrote}
    </mark>
  );
  if (!at) return mark;
  return (
    <>
      {item.sentence.slice(0, at.start)}
      {mark}
      {item.sentence.slice(at.end)}
    </>
  );
}

export function DiaryMistakeSession({
  items,
  before,
  onRecord,
  onJudge,
  onClose,
}: {
  /** Today's sentences, in order. */
  items: DiaryMistake[];
  /** Today's earlier answers: the count and the result go on from there. */
  before: DayResults<DiaryMistake>;
  onRecord: (id: string, correct: boolean, answer?: string) => Promise<void>;
  /** Asks the AI about a wording that is not one of the known answers. */
  onJudge: (id: string, answer: string) => Promise<{ correct: boolean; why: string }>;
  onClose: () => void;
}) {
  const { t, errorText } = useMistakesT();
  // Fixed when the session opens: the list behind it changes with every answer.
  const [queue] = useState(items);
  const [doneBefore] = useState(() => countBefore(before));
  const [index, setIndex] = useState(0);
  const [step, setStep] = useState<Step>("ask");
  /** 0 none · 1 what is wrong · 2 the first letters too. */
  const [hintLevel, setHintLevel] = useState<0 | 1 | 2>(0);
  const [text, setText] = useState("");
  const [firstTry, setFirstTry] = useState("");
  /** What is wrong with the last answer, from the AI ("" when it has nothing to add). */
  const [why, setWhy] = useState("");
  /** The right answer was put another way than `correct`. */
  const [ownWay, setOwnWay] = useState("");
  const [checking, setChecking] = useState(false);
  /** The AI could not be reached: the answer was only compared with the known ones. */
  const [unchecked, setUnchecked] = useState(false);
  const [retypeOff, setRetypeOff] = useState(false);
  const [missed, setMissed] = useState<DiaryMistake[]>(before.missed);
  const [rightCount, setRightCount] = useState(before.right);
  const inputRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const item = queue[index] ?? null;
  const writing = queue[0]?.source === "writing";
  const title = t(writing ? "writingTitle" : "diaryTitle");

  useEffect(() => {
    if (step === "right" || step === "retyped") nextRef.current?.focus();
    else inputRef.current?.querySelector("textarea")?.focus();
  }, [index, step]);

  if (!item) {
    return (
      <ModalShell title={title} onClose={onClose}>
        <div className="py-6 text-center">
          <p className="text-lg font-bold text-zinc-900 dark:text-zinc-50">{t("doneToday")}</p>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">
            {t("diaryTally", { right: rightCount, total: rightCount + missed.length })}
          </p>
          {missed.length ? (
            <div className="mx-auto mt-4 max-w-md rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-left text-sm dark:border-zinc-700 dark:bg-zinc-800/50">
              <p className="mb-2 text-xs font-semibold text-zinc-500 dark:text-zinc-400">{t("diaryTomorrow")}</p>
              <ul className="space-y-1.5">
                {missed.map((m) => (
                  <li key={m.id} className="leading-relaxed text-zinc-700 dark:text-zinc-200">
                    <span className="text-rose-700 line-through dark:text-rose-300">{m.wrote}</span>
                    <span className="text-zinc-400"> → </span>
                    <span className="font-semibold">{m.correct}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <p className="mx-auto mt-3 max-w-sm text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            {t(writing ? "writingDoneHint" : "diaryDoneHint")}
          </p>
          <button type="button" className={`${btnPrimary} mt-5`} onClick={onClose}>
            {t("close")}
          </button>
        </div>
      </ModalShell>
    );
  }

  // Saved in the background: the next sentence never waits for it.
  const save = (correct: boolean, answer?: string) => {
    onRecord(item.id, correct, answer).catch((e) => toast.error(errorText(e, "saveResultFailed")));
  };

  const next = () => {
    setIndex((i) => i + 1);
    setStep("ask");
    setText("");
    setHintLevel(0);
    setFirstTry("");
    setWhy("");
    setOwnWay("");
    setUnchecked(false);
    setRetypeOff(false);
  };

  const submit = async () => {
    const typed = text.trim();
    if (!typed || checking) return;
    // A known answer passes at once; any other wording is judged by the AI.
    const known = isDiaryAnswerRight(item, typed);
    let right = known;
    let reason = "";
    let failed = false;
    if (!known) {
      setChecking(true);
      try {
        const verdict = await onJudge(item.id, typed);
        right = verdict.correct;
        reason = verdict.why;
      } catch {
        failed = true;
      }
      setChecking(false);
    }
    setWhy(reason);
    setUnchecked(failed);
    if (right && !known) setOwnWay(typed);

    if (step === "ask") {
      if (right) {
        // With the first letters shown it is not known yet: asked again tomorrow.
        if (hintLevel === 2) {
          save(false);
          setMissed((m) => [...m, item]);
        } else {
          save(true, typed);
          setRightCount((n) => n + 1);
        }
        setStep("right");
      } else {
        // Not saved yet: closing here leaves the sentence due instead of skipping it.
        setFirstTry(typed);
        setText("");
        setStep("retype");
      }
      return;
    }
    if (step === "retype") {
      if (!right) {
        setRetypeOff(true);
        return;
      }
      save(false);
      setMissed((m) => [...m, item]);
      setStep("retyped");
    }
  };

  const showHint = () => {
    // No written hint: straight to the first letters.
    setHintLevel((l) => (l === 0 && item.hint ? 1 : 2));
    inputRef.current?.querySelector("textarea")?.focus();
  };

  /** "I don't know": the answer, to be typed; the sentence comes back tomorrow. */
  const giveUp = () => {
    setText("");
    setStep("retype");
  };

  const answered = step === "right" || step === "retyped";
  const showAnswer = step !== "ask";

  return (
    <ModalShell title={`${title} · ${doneBefore + index + 1}/${doneBefore + queue.length}`} onClose={onClose}>
      <div className="space-y-4">
        <div className="h-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
          <div
            className="h-full rounded-full bg-rose-500 transition-all"
            style={{ width: `${((doneBefore + index + Number(answered)) / (doneBefore + queue.length)) * 100}%` }}
          />
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white px-4 py-3.5 dark:border-zinc-700 dark:bg-zinc-900">
          <p className="text-[15px] leading-8 text-zinc-800 dark:text-zinc-100">
            <DiarySentence item={item} fixed={answered && !ownWay ? item.correct : ""} />
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
            <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
              {writing ? t("writingSource") : t(`diaryKind_${item.kind}`)}
            </span>
            {item.seenCount > 1 ? (
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
                {t("diarySeen", { n: item.seenCount })}
              </span>
            ) : null}
            {item.streak > 0 ? (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                {t("diaryStreak", { n: item.streak, total: DIARY_MISTAKE_DONE_STREAK })}
              </span>
            ) : null}
          </div>
        </div>

        {showAnswer ? (
          <div className="space-y-2 text-sm leading-relaxed" aria-live="polite">
            {step === "right" ? (
              <>
                <p className="flex items-start gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
                  <Check className="mt-1 h-4 w-4 shrink-0" aria-hidden />
                  <span>{ownWay ? t("diaryOwnWayRight", { answer: ownWay }) : t("rightAnswer")}</span>
                </p>
                {ownWay ? (
                  <p className="pl-[1.375rem] text-zinc-600 dark:text-zinc-300">
                    {t("diaryAnotherWay", { answer: item.correct })}
                  </p>
                ) : null}
              </>
            ) : (
              <>
                {firstTry ? (
                  <p className="flex items-start gap-1.5 text-rose-700 dark:text-rose-300">
                    <X className="mt-1 h-4 w-4 shrink-0" aria-hidden />
                    <span>{t("diaryYouTyped", { answer: firstTry })}</span>
                  </p>
                ) : null}
                {step === "retype" && why && !retypeOff ? (
                  <p className="pl-[1.375rem] text-zinc-700 dark:text-zinc-200">{why}</p>
                ) : null}
                <p className="flex items-start gap-1.5 text-emerald-700 dark:text-emerald-300">
                  <Check className="mt-1 h-4 w-4 shrink-0" aria-hidden />
                  <span className="font-semibold">{item.correct}</span>
                </p>
              </>
            )}
            {step === "retype" && unchecked && !retypeOff ? (
              <p className="text-xs text-amber-700 dark:text-amber-300">{t("diaryUnchecked")}</p>
            ) : null}
            {item.tip ? (
              <p className="flex items-start gap-1.5 rounded-xl bg-zinc-50 px-3 py-2 text-zinc-600 dark:bg-zinc-800/50 dark:text-zinc-300">
                <Lightbulb className="mt-1 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden />
                <span>{item.tip}</span>
              </p>
            ) : null}
          </div>
        ) : null}

        {step === "ask" && hintLevel > 0 ? (
          <div
            className="space-y-1.5 rounded-xl bg-amber-50 px-3 py-2.5 text-sm leading-relaxed text-amber-950 dark:bg-amber-500/10 dark:text-amber-100"
            aria-live="polite"
          >
            {item.hint ? (
              <p className="flex items-start gap-1.5">
                <Lightbulb className="mt-1 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden />
                <span>{item.hint}</span>
              </p>
            ) : null}
            {hintLevel === 2 ? (
              <>
                <p className="break-words font-mono text-[15px] font-semibold">
                  {firstLetters(item.wrote, item.correct)}
                </p>
                <p className="text-xs opacity-80">{t("diaryLettersNote")}</p>
              </>
            ) : null}
          </div>
        ) : null}

        {answered ? (
          <button ref={nextRef} type="button" className={`${btnPrimary} w-full py-2.5`} onClick={next}>
            {index + 1 < queue.length ? t("quizNext") : t("seeResult")}
          </button>
        ) : (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <p className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
              {step === "ask" ? t("diaryAsk") : t("diaryRetype")}
            </p>
            <div ref={inputRef} className="flex items-end gap-2">
              <AutoTextarea
                value={text}
                maxLength={300}
                aria-label={step === "ask" ? t("diaryAsk") : t("diaryRetype")}
                aria-invalid={retypeOff}
                placeholder={t("diaryPlaceholder")}
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                readOnly={checking}
                onChange={(e) => {
                  setText(e.target.value);
                  setRetypeOff(false);
                }}
                // Typing it is the practice.
                onPaste={(e) => e.preventDefault()}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void submit();
                  }
                }}
              />
              <button type="submit" className={`${btnPrimary} shrink-0 px-5 py-2.5`} disabled={!text.trim() || checking}>
                {checking ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                {checking ? t("diaryChecking") : t("check")}
              </button>
            </div>
            {retypeOff ? (
              <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">
                {why || t("diaryRetypeOff")}
              </p>
            ) : null}
            {step === "ask" ? (
              <div className="flex flex-wrap gap-2 pt-1">
                {hintLevel < 2 ? (
                  <button type="button" className={btnSecondary} onClick={showHint} disabled={checking}>
                    <Lightbulb className="h-4 w-4 text-amber-500" aria-hidden />
                    {hintLevel === 0 ? t("diaryHint") : t("diaryHintMore")}
                  </button>
                ) : null}
                {hintLevel > 0 ? (
                  <button type="button" className={btnSecondary} onClick={giveUp} disabled={checking}>
                    <Eye className="h-4 w-4" aria-hidden /> {t("diaryGiveUp")}
                  </button>
                ) : null}
              </div>
            ) : null}
          </form>
        )}
      </div>
    </ModalShell>
  );
}
