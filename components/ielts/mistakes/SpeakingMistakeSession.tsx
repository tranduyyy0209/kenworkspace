"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Lightbulb, Loader2, Mic, Square, Volume2, X } from "lucide-react";
import { toast } from "react-toastify";
import { DIARY_MISTAKE_DONE_STREAK, locatePhrase } from "@/lib/diary-mistakes/shared";
import {
  acquireBoostedMicrophoneStream,
  startSegmentRecording,
  type BoostedMicSession,
} from "@/lib/ielts-speaking-recorder";
import { fixedSentence, type SpeakingMistake } from "@/lib/speaking-mistakes/shared";
import { ModalShell, btnGhost, btnPrimary, btnSecondary } from "@/components/ielts/mistakes/mistake-ui";
import { MistakeApiError, useMistakesT } from "@/components/ielts/mistakes/mistakes-i18n";
import { speakEnglish, stopSpeaking } from "@/components/ielts/mistakes/speak";
import type { SpokenCheck } from "@/components/ielts/mistakes/use-speaking-mistakes";

const MAX_RECORDING_MS = 45_000;

type Clip = { blob: Blob; blobMime: string; fileExt: string };
type Mic = "idle" | "starting" | "recording" | "checking";

function Sentence({ item, fixed }: { item: SpeakingMistake; fixed: boolean }) {
  const at = locatePhrase(item.sentence, item.wrote);
  if (!at) return <>{fixed ? item.correct : item.sentence}</>;
  return (
    <>
      {item.sentence.slice(0, at.start)}
      {fixed ? (
        <mark className="rounded bg-emerald-100 px-1 font-semibold text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-100">
          {item.correct}
        </mark>
      ) : (
        <mark className="rounded bg-rose-100 px-1 font-semibold text-rose-800 underline decoration-rose-400 decoration-wavy underline-offset-4 dark:bg-rose-500/20 dark:text-rose-100">
          {item.sentence.slice(at.start, at.end)}
        </mark>
      )}
      {item.sentence.slice(at.end)}
    </>
  );
}

export function SpeakingMistakeSession({
  items,
  doneBefore,
  onSay,
  onGiveUp,
  onDismiss,
  onClose,
}: {
  /** Today's sentences, in order. */
  items: SpeakingMistake[];
  /** Already done today: the count goes on from there. */
  doneBefore: number;
  onSay: (id: string, clip: Clip, count: boolean) => Promise<SpokenCheck>;
  onGiveUp: (id: string) => Promise<void>;
  onDismiss: (id: string) => Promise<void>;
  onClose: () => void;
}) {
  const { t, errorText } = useMistakesT();
  // Fixed when the session opens: the list behind it changes with every answer.
  const [queue] = useState(items);
  const [index, setIndex] = useState(0);
  /** The result that counts: null until the first try (or "I don't know"). */
  const [result, setResult] = useState<"right" | "wrong" | null>(null);
  const [check, setCheck] = useState<SpokenCheck | null>(null);
  const [hint, setHint] = useState(false);
  const [mic, setMic] = useState<Mic>("idle");
  const [problem, setProblem] = useState("");
  const [missed, setMissed] = useState<SpeakingMistake[]>([]);
  const [rightCount, setRightCount] = useState(0);
  const item = queue[index] ?? null;

  const micRef = useRef<BoostedMicSession | null>(null);
  const recordingRef = useRef<ReturnType<typeof startSegmentRecording> | null>(null);
  const timerRef = useRef<number | undefined>(undefined);
  const closedRef = useRef(false);

  const releaseMic = useCallback(() => {
    window.clearTimeout(timerRef.current);
    recordingRef.current = null;
    micRef.current?.dispose();
    micRef.current = null;
  }, []);

  useEffect(() => {
    closedRef.current = false;
    return () => {
      closedRef.current = true;
      stopSpeaking();
      releaseMic();
    };
  }, [releaseMic]);

  const finish = async () => {
    const recording = recordingRef.current;
    if (!recording || !item) return;
    recordingRef.current = null;
    window.clearTimeout(timerRef.current);
    setMic("checking");
    const first = result === null;
    try {
      const clip = await recording.stop();
      releaseMic();
      const verdict = await onSay(item.id, clip, first);
      if (closedRef.current) return;
      setCheck(verdict);
      if (first) {
        setResult(verdict.correct ? "right" : "wrong");
        if (verdict.correct) setRightCount((n) => n + 1);
        else setMissed((m) => [...m, item]);
      }
    } catch (e) {
      releaseMic();
      if (closedRef.current) return;
      const tooShort = e instanceof Error && e.message === "recording_too_short";
      const unheard = tooShort || (e instanceof MistakeApiError && e.code === "no_speech");
      setProblem(t(unheard ? "sayNotHeard" : "sayCheckFailed"));
    }
    setMic("idle");
  };
  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
  });

  const start = async () => {
    stopSpeaking();
    setProblem("");
    setCheck(null);
    setMic("starting");
    try {
      const session = await acquireBoostedMicrophoneStream();
      if (closedRef.current) {
        session.dispose();
        return;
      }
      micRef.current = session;
      recordingRef.current = startSegmentRecording(session.stream);
      timerRef.current = window.setTimeout(() => void finishRef.current(), MAX_RECORDING_MS);
      setMic("recording");
    } catch {
      releaseMic();
      setProblem(t("sayNoMic"));
      setMic("idle");
    }
  };

  const giveUp = () => {
    if (!item) return;
    onGiveUp(item.id).catch((e) => toast.error(errorText(e, "saveResultFailed")));
    setMissed((m) => [...m, item]);
    setResult("wrong");
    setCheck(null);
    setProblem("");
  };

  const next = () => {
    stopSpeaking();
    setIndex((i) => i + 1);
    setResult(null);
    setCheck(null);
    setHint(false);
    setProblem("");
  };

  const dismiss = () => {
    if (!item) return;
    onDismiss(item.id).catch((e) => toast.error(errorText(e, "deleteFailed")));
    next();
  };

  if (!item) {
    return (
      <ModalShell title={t("sayTitle")} onClose={onClose}>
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
          <button type="button" className={`${btnPrimary} mt-5`} onClick={onClose}>
            {t("close")}
          </button>
        </div>
      </ModalShell>
    );
  }

  const answered = result !== null;
  const position = doneBefore + index;
  const total = doneBefore + queue.length;
  const busy = mic !== "idle";

  return (
    <ModalShell title={`${t("sayTitle")} · ${position + 1}/${total}`} onClose={onClose}>
      <div className="space-y-4">
        <div className="h-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
          <div
            className="h-full rounded-full bg-rose-500 transition-all"
            style={{ width: `${((position + Number(answered)) / total) * 100}%` }}
          />
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white px-4 py-3.5 dark:border-zinc-700 dark:bg-zinc-900">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">{item.questionText}</p>
          <p className="mt-1.5 text-[15px] leading-8 text-zinc-800 dark:text-zinc-100">
            <Sentence item={item} fixed={answered} />
          </p>
          {item.seenCount > 1 || item.streak > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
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
          ) : null}
        </div>

        <div className="space-y-2 text-sm leading-relaxed" aria-live="polite">
          {check ? (
            <div
              className={`flex items-start gap-1.5 ${
                check.correct ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"
              }`}
            >
              {check.correct ? (
                <Check className="mt-1 h-4 w-4 shrink-0" aria-hidden />
              ) : (
                <X className="mt-1 h-4 w-4 shrink-0" aria-hidden />
              )}
              <div>
                <p className="font-semibold">{t(check.correct ? "rightAnswer" : "sayStillWrong")}</p>
                <p className="text-zinc-600 dark:text-zinc-300">{t("sayHeard", { text: check.heard })}</p>
                {check.why ? <p className="text-zinc-700 dark:text-zinc-200">{check.why}</p> : null}
              </div>
            </div>
          ) : null}
          {answered && item.tip ? (
            <p className="flex items-start gap-1.5 rounded-xl bg-zinc-50 px-3 py-2 text-zinc-600 dark:bg-zinc-800/50 dark:text-zinc-300">
              <Lightbulb className="mt-1 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden />
              <span>{item.tip}</span>
            </p>
          ) : null}
          {!answered && hint && item.hint ? (
            <p className="flex items-start gap-1.5 rounded-xl bg-amber-50 px-3 py-2 text-amber-950 dark:bg-amber-500/10 dark:text-amber-100">
              <Lightbulb className="mt-1 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden />
              <span>{item.hint}</span>
            </p>
          ) : null}
          {problem ? <p className="text-amber-700 dark:text-amber-300">{problem}</p> : null}
        </div>

        <p className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
          {answered ? (result === "wrong" ? t("sayAgainRight") : "") : t("sayAsk")}
        </p>

        <button
          type="button"
          className={`${result === "right" ? btnSecondary : btnPrimary} w-full py-2.5`}
          disabled={mic === "starting" || mic === "checking"}
          onClick={() => void (mic === "recording" ? finish() : start())}
        >
          {mic === "checking" || mic === "starting" ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : mic === "recording" ? (
            <Square className="h-4 w-4 animate-pulse fill-current" aria-hidden />
          ) : (
            <Mic className="h-4 w-4" aria-hidden />
          )}
          {mic === "checking"
            ? t("diaryChecking")
            : mic === "recording"
              ? t("sayStop")
              : t(answered || problem ? "sayAgain" : "sayStart")}
        </button>

        {answered ? (
          <div className="flex gap-2">
            <button
              type="button"
              className={btnSecondary}
              disabled={busy}
              onClick={() => void speakEnglish(fixedSentence(item))}
            >
              <Volume2 className="h-4 w-4" aria-hidden /> {t("sayListen")}
            </button>
            <button type="button" className={`${btnPrimary} flex-1`} disabled={busy} onClick={next}>
              {index + 1 < queue.length ? t("quizNext") : t("seeResult")}
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap justify-between gap-2">
            {item.hint && !hint ? (
              <button type="button" className={btnGhost} onClick={() => setHint(true)}>
                {t("diaryHint")}
              </button>
            ) : null}
            <button type="button" className={btnGhost} disabled={busy} onClick={giveUp}>
              {t("diaryGiveUp")}
            </button>
            <button type="button" className={btnGhost} disabled={busy} onClick={dismiss}>
              {t("sayNotMistake")}
            </button>
          </div>
        )}
      </div>
    </ModalShell>
  );
}
