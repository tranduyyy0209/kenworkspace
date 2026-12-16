"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, ExternalLink, X } from "lucide-react";
import {
  TFNG,
  YNNG,
  formatExpected,
  gradeRedoAnswer,
  optionLetters,
  redoAnswerKind,
} from "@/lib/ielts-mistakes/grade";
import type { RedoQuestion } from "@/lib/ielts-mistakes/question-types";
import { ClipAudioPlayer } from "@/components/ielts/mistakes/ClipAudioPlayer";
import { btnPrimary, inputClass } from "@/components/ielts/mistakes/mistake-ui";
import { useMistakesT } from "@/components/ielts/mistakes/mistakes-i18n";

export type RedoResult = { answer: string; correct: boolean };

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

/** Passage / transcript with the evidence sentence highlighted (when it can be found). */
function TextWithEvidence({ text, evidence }: { text: string; evidence: string | null }) {
  const markRef = useRef<HTMLElement>(null);
  const parts = useMemo((): ReactNode[] => {
    if (!evidence) return [text];
    const ev = collapse(evidence).replace(/^[“"'‘]|[”"'’]$/g, "");
    if (ev.length < 8) return [text];
    // Try the whole quote, then its first 60 characters (quotes are sometimes trimmed).
    for (const needle of [ev, ev.slice(0, 60)]) {
      const i = text.indexOf(needle);
      if (i >= 0) {
        return [
          text.slice(0, i),
          <mark
            key="ev"
            ref={markRef}
            className="rounded bg-emerald-200/80 px-0.5 text-emerald-950 dark:bg-emerald-500/30 dark:text-emerald-50"
          >
            {text.slice(i, i + needle.length)}
          </mark>,
          text.slice(i + needle.length),
        ];
      }
    }
    return [text];
  }, [text, evidence]);

  // Scroll only the passage box (not the dialog) so the highlight sits in its middle.
  useEffect(() => {
    const mark = markRef.current;
    const box = mark?.closest<HTMLElement>("[data-scroll-box]");
    if (!mark || !box) return;
    const top = mark.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    box.scrollTo({ top: Math.max(0, top - box.clientHeight / 3), behavior: "smooth" });
  }, [parts]);

  return <div className="whitespace-pre-line text-sm leading-7 text-zinc-700 dark:text-zinc-200">{parts}</div>;
}

function ChoiceButton({
  label,
  selected,
  state,
  onClick,
  disabled,
}: {
  label: string;
  selected: boolean;
  state: "idle" | "right" | "wrong";
  onClick: () => void;
  disabled: boolean;
}) {
  const tone =
    state === "right"
      ? "border-emerald-400 bg-emerald-50 text-emerald-800 dark:border-emerald-500/60 dark:bg-emerald-500/10 dark:text-emerald-200"
      : state === "wrong"
        ? "border-red-300 bg-red-50 text-red-700 dark:border-red-500/50 dark:bg-red-500/10 dark:text-red-200"
        : selected
          ? "border-rose-400 bg-rose-50 text-rose-800 dark:border-rose-500/60 dark:bg-rose-500/10 dark:text-rose-100"
          : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`min-w-[3rem] cursor-pointer rounded-lg border px-3 py-2 text-sm font-semibold transition disabled:cursor-default ${tone}`}
    >
      {label}
    </button>
  );
}

export function RedoQuestionCard({
  question,
  onAnswered,
}: {
  question: RedoQuestion;
  onAnswered: (result: RedoResult) => void;
}) {
  const { t } = useMistakesT();
  const kind = redoAnswerKind(question.expected, question.options, question.instruction);
  const letters = optionLetters(question.options);
  const expectedLetters = Array.isArray(question.expected) ? question.expected : [question.expected];
  // A choose-TWO pair: both letters are listed as the answer to each question.
  const pickTwo =
    kind === "letters" && expectedLetters.length === 2 && expectedLetters.every((e) => /^[A-Z]$/i.test(e));

  const [text, setText] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [result, setResult] = useState<RedoResult | null>(null);
  const [showText, setShowText] = useState(question.skill === "reading");

  const check = (answer: string) => {
    if (result || !answer.trim()) return;
    const correct = gradeRedoAnswer(answer, question.expected);
    const r = { answer, correct };
    setResult(r);
    setShowText(true);
    onAnswered(r);
  };

  const pick = (value: string) => {
    if (result) return;
    if (!pickTwo) {
      setPicked([value]);
      check(value);
      return;
    }
    const next = picked.includes(value) ? picked.filter((p) => p !== value) : [...picked, value].slice(-2);
    setPicked(next);
    if (next.length === 2) check(next.join(" "));
  };

  const choiceState = (value: string): "idle" | "right" | "wrong" => {
    if (!result) return "idle";
    const isExpected = expectedLetters.some((e) => e.toUpperCase() === value.toUpperCase());
    if (isExpected) return "right";
    return picked.includes(value) ? "wrong" : "idle";
  };

  const choices =
    kind === "tfng" ? [...TFNG] : kind === "yng" ? [...YNNG] : kind === "letters" ? letters : [];

  const textLabel =
    question.skill === "reading"
      ? t("passageLabel", { title: question.passageTitle || `Passage ${question.part}` })
      : t("transcript");
  // A single-letter answer with no options listed: the choices are on a map / list in the test.
  const optionsElsewhere =
    !question.options &&
    expectedLetters.length > 0 &&
    expectedLetters.every((e) => /^[A-Z]$/.test(e)) &&
    kind === "text";

  return (
    <div className="space-y-3">
      {question.skill === "listening" && question.audio ? (
        <ClipAudioPlayer
          urls={question.audio.urls}
          startSec={question.audio.startSec}
          endSec={question.audio.endSec}
          approx={question.audio.approx}
        />
      ) : null}

      <div className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-700 dark:bg-zinc-900">
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
            {t("question", { n: question.questionNumber })}
          </span>
          <a
            href={question.openHref}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
          >
            {t("openTest")} <ExternalLink className="h-3 w-3" aria-hidden />
          </a>
        </div>
        {question.instruction ? (
          <p className="mb-2 text-xs italic text-zinc-500 dark:text-zinc-400">{question.instruction}</p>
        ) : null}
        {question.questionText ? (
          <p className="text-[15px] font-medium leading-relaxed text-zinc-900 dark:text-zinc-50">
            {question.questionText}
          </p>
        ) : (
          <p className="text-sm text-zinc-500">{t("openTestToSee", { n: question.questionNumber })}</p>
        )}
        {question.options && kind !== "tfng" && kind !== "yng" ? (
          <div className="mt-2 whitespace-pre-line rounded-lg bg-zinc-50 px-3 py-2 text-sm leading-relaxed text-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-200">
            {question.options}
          </div>
        ) : null}

        {optionsElsewhere ? (
          <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">{t("mapHint")}</p>
        ) : null}

        <div className="mt-3">
          {choices.length > 0 ? (
            <>
              {pickTwo && !result ? (
                <p className="mb-1.5 text-xs text-zinc-500">{t("pickTwo")}</p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {choices.map((c) => (
                  <ChoiceButton
                    key={c}
                    label={c}
                    selected={picked.includes(c)}
                    state={choiceState(c)}
                    onClick={() => pick(c)}
                    disabled={Boolean(result)}
                  />
                ))}
              </div>
            </>
          ) : (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                check(text);
              }}
            >
              <input
                className={inputClass}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={t("typeAnswer")}
                disabled={Boolean(result)}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
              />
              <button type="submit" className={btnPrimary} disabled={Boolean(result) || !text.trim()}>
                {t("check")}
              </button>
            </form>
          )}
        </div>

        {result ? (
          <div
            className={`mt-3 rounded-lg px-3 py-2 text-sm ${
              result.correct
                ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200"
                : "bg-red-50 text-red-800 dark:bg-red-500/10 dark:text-red-200"
            }`}
          >
            <p className="flex items-center gap-1.5 font-semibold">
              {result.correct ? <Check className="h-4 w-4" aria-hidden /> : <X className="h-4 w-4" aria-hidden />}
              {result.correct ? t("rightAnswer") : t("wrongAnswer", { answer: formatExpected(question.expected) })}
            </p>
            {!result.correct ? <p className="mt-0.5 text-xs opacity-80">{t("yourAnswer", { answer: result.answer })}</p> : null}
            {question.evidence ? (
              <p className="mt-2 border-l-2 border-current/30 pl-2 text-[13px] italic leading-relaxed opacity-90">
                “{collapse(question.evidence)}”
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      {question.passage ? (
        <div className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900">
          <button
            type="button"
            onClick={() => setShowText((v) => !v)}
            className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-xs font-semibold text-zinc-600 dark:text-zinc-300"
          >
            <span>
              {textLabel}
              {question.skill === "listening" && !result ? t("transcriptAfter") : ""}
            </span>
            <ChevronDown className={`h-4 w-4 transition ${showText ? "rotate-180" : ""}`} aria-hidden />
          </button>
          {showText ? (
            <div
              data-scroll-box
              className="max-h-[45vh] overflow-y-auto border-t border-zinc-100 px-3 py-3 dark:border-zinc-800"
            >
              <TextWithEvidence text={question.passage} evidence={result ? question.evidence : null} />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
