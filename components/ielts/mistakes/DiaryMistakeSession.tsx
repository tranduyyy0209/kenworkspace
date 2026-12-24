"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Lightbulb, X } from "lucide-react";
import { toast } from "react-toastify";
import {
  DIARY_MISTAKE_DONE_STREAK,
  isDiaryAnswerRight,
  locatePhrase,
  type DiaryMistake,
} from "@/lib/diary-mistakes/shared";
import { AutoTextarea, ModalShell, btnGhost, btnPrimary } from "@/components/ielts/mistakes/mistake-ui";
import { useMistakesT } from "@/components/ielts/mistakes/mistakes-i18n";

/**
 * ask: fix the phrase, no help · right: correct at the first try ·
 * retype: it was wrong, the answer must be typed before going on · retyped: done.
 */
type Step = "ask" | "right" | "retype" | "retyped";

/** The diary sentence with the wrong phrase marked, or replaced by the right one. */
function DiarySentence({ item, fixed }: { item: DiaryMistake; fixed: boolean }) {
  const at = locatePhrase(item.sentence, item.wrote);
  const mark = fixed ? (
    <mark className="rounded bg-emerald-100 px-1 font-semibold text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-100">
      {item.correct}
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
  count,
  onRecord,
  onDismiss,
  onClose,
}: {
  /** Every sentence due, in order. */
  items: DiaryMistake[];
  /** How many of them to practise now (what is left of today's share). */
  count: number;
  onRecord: (id: string, correct: boolean, answer?: string) => Promise<void>;
  onDismiss: (id: string) => Promise<void>;
  onClose: () => void;
}) {
  const { t, errorText } = useMistakesT();
  // Fixed when the session opens: the list behind it changes with every answer.
  const [queue, setQueue] = useState(() => items.slice(0, count));
  const [spares, setSpares] = useState(() => items.slice(count));
  const [index, setIndex] = useState(0);
  const [step, setStep] = useState<Step>("ask");
  const [text, setText] = useState("");
  const [firstTry, setFirstTry] = useState("");
  const [retypeOff, setRetypeOff] = useState(false);
  const [missed, setMissed] = useState<DiaryMistake[]>([]);
  const [rightCount, setRightCount] = useState(0);
  const inputRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const item = queue[index] ?? null;

  useEffect(() => {
    if (step === "right" || step === "retyped") nextRef.current?.focus();
    else inputRef.current?.querySelector("textarea")?.focus();
  }, [index, step]);

  if (!item) {
    return (
      <ModalShell title={t("diaryTitle")} onClose={onClose}>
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
            {t("diaryDoneHint")}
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
    setFirstTry("");
    setRetypeOff(false);
  };

  const submit = () => {
    const typed = text.trim();
    if (!typed) return;
    if (step === "ask") {
      if (isDiaryAnswerRight(item, typed)) {
        save(true);
        setRightCount((n) => n + 1);
        setStep("right");
      } else {
        // Not saved yet: "mine is right too" may still turn it round, and
        // closing here leaves the sentence due instead of skipping it.
        setFirstTry(typed);
        setText("");
        setStep("retype");
      }
      return;
    }
    if (step === "retype") {
      if (!isDiaryAnswerRight(item, typed)) {
        setRetypeOff(true);
        return;
      }
      save(false);
      setMissed((m) => [...m, item]);
      setStep("retyped");
    }
  };

  const mineIsRight = () => {
    save(true, firstTry);
    setRightCount((n) => n + 1);
    next();
  };

  const notAMistake = () => {
    onDismiss(item.id).catch((e) => toast.error(errorText(e, "saveFailed")));
    // It does not count for today, so another one takes its place.
    if (spares.length) {
      setQueue((q) => [...q.filter((m) => m.id !== item.id), spares[0]!]);
      setSpares((s) => s.slice(1));
      setIndex((i) => i - 1);
    }
    next();
  };

  const answered = step === "right" || step === "retyped";
  const showAnswer = step !== "ask";

  return (
    <ModalShell title={`${t("diaryTitle")} · ${index + 1}/${queue.length}`} onClose={onClose}>
      <div className="space-y-4">
        <div className="h-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
          <div
            className="h-full rounded-full bg-rose-500 transition-all"
            style={{ width: `${((index + Number(answered)) / queue.length) * 100}%` }}
          />
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white px-4 py-3.5 dark:border-zinc-700 dark:bg-zinc-900">
          <p className="text-[15px] leading-8 text-zinc-800 dark:text-zinc-100">
            <DiarySentence item={item} fixed={answered} />
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
            <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
              {t(`diaryKind_${item.kind}`)}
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
              <p className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
                <Check className="h-4 w-4 shrink-0" aria-hidden /> {t("rightAnswer")}
              </p>
            ) : (
              <>
                <p className="flex items-start gap-1.5 text-rose-700 dark:text-rose-300">
                  <X className="mt-1 h-4 w-4 shrink-0" aria-hidden />
                  <span>{t("diaryYouTyped", { answer: firstTry })}</span>
                </p>
                <p className="flex items-start gap-1.5 text-emerald-700 dark:text-emerald-300">
                  <Check className="mt-1 h-4 w-4 shrink-0" aria-hidden />
                  <span className="font-semibold">{item.correct}</span>
                </p>
              </>
            )}
            {item.tip ? (
              <p className="flex items-start gap-1.5 rounded-xl bg-zinc-50 px-3 py-2 text-zinc-600 dark:bg-zinc-800/50 dark:text-zinc-300">
                <Lightbulb className="mt-1 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden />
                <span>{item.tip}</span>
              </p>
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
              submit();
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
                onChange={(e) => {
                  setText(e.target.value);
                  setRetypeOff(false);
                }}
                // Typing it is the practice.
                onPaste={(e) => e.preventDefault()}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    submit();
                  }
                }}
              />
              <button type="submit" className={`${btnPrimary} shrink-0 px-5 py-2.5`} disabled={!text.trim()}>
                {t("check")}
              </button>
            </div>
            {retypeOff ? (
              <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">
                {t("diaryRetypeOff")}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-1">
              {step === "retype" ? (
                <button type="button" className={btnGhost} onClick={mineIsRight}>
                  {t("diaryMineRight")}
                </button>
              ) : null}
              <button type="button" className={btnGhost} onClick={notAMistake}>
                {t("diaryNotMistake")}
              </button>
            </div>
          </form>
        )}
      </div>
    </ModalShell>
  );
}
