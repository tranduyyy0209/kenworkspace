"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, ExternalLink, X } from "lucide-react";
import { TFNG, YNNG, formatExpected, gradeRedoAnswer, optionLetters, redoAnswerKind } from "@/lib/ielts-mistakes/grade";
import type { PassageFocus } from "@/lib/ielts-mistakes/passage-focus";
import type { OptionNote } from "@/lib/ielts-mistakes/option-notes";
import type { RedoQuestion } from "@/lib/ielts-mistakes/question-types";
import { HighlightableSegment } from "@/components/ielts/HighlightContext";
import { ClipAudioPlayer } from "@/components/ielts/mistakes/ClipAudioPlayer";
import { btnPrimary, inputClass } from "@/components/ielts/mistakes/mistake-ui";
import { useMistakesT } from "@/components/ielts/mistakes/mistakes-i18n";

export type RedoResult = { answer: string; correct: boolean };

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * Text the study tools work on (see RedoStudyTools). The spaces keep its first
 * and last words apart from the text next to it when a selection snaps to words.
 */
function StudyText({ id, children }: { id: string; children: string }) {
  return (
    <>
      {" "}
      <HighlightableSegment id={id}>{children}</HighlightableSegment>{" "}
    </>
  );
}

/** Where the evidence sentence stands in `text`, or null. */
function findEvidence(text: string, evidence: string | null): { start: number; end: number } | null {
  if (!evidence) return null;
  const ev = collapse(evidence).replace(/^[“"'‘]|[”"'’]$/g, "");
  if (ev.length < 8) return null;
  // Try the whole quote, then its first 60 characters (quotes are sometimes trimmed).
  for (const needle of [ev, ev.slice(0, 60)]) {
    const start = text.indexOf(needle);
    if (start >= 0) return { start, end: start + needle.length };
  }
  return null;
}

/** Scrolls only the text box (not the dialog), so `el` sits `ratio` of the way down it. */
function scrollBoxTo(el: HTMLElement | null, ratio: number, behavior: ScrollBehavior) {
  const box = el?.closest<HTMLElement>("[data-scroll-box]");
  if (!el || !box) return;
  const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
  box.scrollTo({ top: Math.max(0, top - box.clientHeight * ratio), behavior });
}

/**
 * Passage / transcript with the evidence sentence highlighted (when it can be found).
 * With `focus`, the text around it shows only when `whole` is on; it is a segment
 * of its own, so the user's highlights stay in place either way.
 */
function TextWithEvidence({
  id,
  text: fullText,
  evidence,
  focus,
  whole,
}: {
  id: string;
  text: string;
  evidence: string | null;
  focus: PassageFocus | null;
  whole: boolean;
}) {
  const markRef = useRef<HTMLElement>(null);
  const focusRef = useRef<HTMLSpanElement>(null);
  const text = focus ? fullText.slice(focus.start, focus.end) : fullText;
  const range = useMemo(() => findEvidence(text, evidence), [text, evidence]);

  useEffect(() => {
    if (range) scrollBoxTo(markRef.current, 1 / 3, "smooth");
  }, [range]);

  // Opening the whole passage keeps the paragraphs that were on screen in view.
  useLayoutEffect(() => {
    if (whole) scrollBoxTo(focusRef.current, 0.1, "auto");
  }, [whole]);

  return (
    <div className="whitespace-pre-line text-sm leading-7 text-zinc-700 dark:text-zinc-200">
      {" "}
      {focus && whole && focus.start > 0 ? (
        <HighlightableSegment id={`${id}-before`}>{fullText.slice(0, focus.start)}</HighlightableSegment>
      ) : null}
      <span ref={focusRef}>
        <HighlightableSegment id={id} evidence={range ? { ...range, ref: markRef } : null}>
          {text}
        </HighlightableSegment>
      </span>
      {focus && whole && focus.end < fullText.length ? (
        <HighlightableSegment id={`${id}-after`}>{fullText.slice(focus.end)}</HighlightableSegment>
      ) : null}{" "}
    </div>
  );
}

/**
 * A notes / table completion block as the test shows it: one line per row,
 * headings in bold, this question's blank boxed and the others numbered.
 */
function NotesBlock({
  notes,
  q,
  result,
  expected,
}: {
  notes: string;
  q: number;
  result: RedoResult | null;
  expected: string;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const answered = Boolean(result);
  const markRef = useRef<HTMLSpanElement>(null);

  // Scroll only the notes box so this question's blank sits near its middle; a
  // blank already in view stays put, to keep the title on screen.
  useEffect(() => {
    const box = boxRef.current;
    const mark = markRef.current;
    if (!box || !mark) return;
    const top = mark.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    box.scrollTop = top < box.clientHeight * 0.75 ? 0 : top - box.clientHeight / 2.5;
    // `answered`: the box gets shorter then.
  }, [notes, q, answered]);

  const renderLine = (line: string, li: number) =>
    line.split(/(\{\{\d+\}\})/).map((chunk, i) => {
      const m = /^\{\{(\d+)\}\}$/.exec(chunk);
      if (!m) {
        return (
          <HighlightableSegment key={`${li}-${i}`} id={`redo-${q}-notes-${li}-${i}`}>
            {chunk}
          </HighlightableSegment>
        );
      }
      const n = Number(m[1]);
      if (n !== q) {
        return (
          <span
            key={`${li}-${i}`}
            className="mx-1 inline-block min-w-[2.5rem] border-b border-dashed border-zinc-300 text-center align-baseline text-[11px] font-semibold text-zinc-400 dark:border-zinc-600 dark:text-zinc-500"
          >
            {n}
          </span>
        );
      }
      const tone = !result
        ? "border-rose-400 bg-rose-50 text-rose-700 ring-2 ring-rose-200 dark:border-rose-500/60 dark:bg-rose-500/10 dark:text-rose-200 dark:ring-rose-500/20"
        : result.correct
          ? "border-emerald-400 bg-emerald-50 text-emerald-800 dark:border-emerald-500/60 dark:bg-emerald-500/10 dark:text-emerald-200"
          : "border-red-300 bg-red-50 text-red-700 dark:border-red-500/50 dark:bg-red-500/10 dark:text-red-200";
      return (
        <span
          key={`${li}-${i}`}
          ref={markRef}
          className={`mx-1 inline-flex min-w-[4.5rem] items-center justify-center gap-1 rounded-md border px-2 py-0.5 align-baseline text-sm font-semibold ${tone}`}
        >
          <span className="text-[11px] opacity-70">{n}</span>
          {result ? (result.correct ? result.answer : expected) : "?"}
        </span>
      );
    });

  return (
    <div
      ref={boxRef}
      className={`max-h-[38vh] overflow-y-auto rounded-lg bg-zinc-50 px-3 py-2.5 dark:bg-zinc-800/60 ${
        // Beside the passage there is room; the answer box below stays on screen.
        answered ? "lg:max-h-[30vh]" : "lg:max-h-[calc(92dvh-23rem)]"
      }`}
    >
      {/* div, not p: a highlight's tooltip is a div. */}
      {notes.split("\n").map((line, li) => {
        const heading = /^##? /.exec(line)?.[0];
        const tone =
          heading === "# "
            ? "text-center text-[15px] font-bold text-zinc-900 dark:text-zinc-50"
            : heading
              ? "mt-2 font-semibold leading-8 text-zinc-900 first:mt-0 dark:text-zinc-50"
              : "text-[15px] leading-8 text-zinc-800 dark:text-zinc-100";
        return (
          <div key={li} className={tone}>
            {/* The spaces: see StudyText. */ " "}
            {renderLine(heading ? line.slice(heading.length) : line, li)}{" "}
          </div>
        );
      })}
    </div>
  );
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

/** After answering: which other answers are distractors, and why each one is wrong. */
function OptionNotes({
  notes,
  picked,
  unmentioned,
}: {
  notes: OptionNote[];
  picked: string[];
  /** Options the text says nothing about for this question. */
  unmentioned: string[];
}) {
  const { t } = useMistakesT();
  const isPicked = (n: OptionNote) => picked.includes(n.option);
  const sorted = [...notes].sort((a, b) => Number(isPicked(b)) - Number(isPicked(a)));
  const letter = "shrink-0 text-sm font-bold text-zinc-700 dark:text-zinc-200";
  return (
    <div className="mt-3 rounded-lg border border-zinc-200 px-3 py-2.5 dark:border-zinc-700">
      <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">{t("otherOptions")}</p>
      <ul className="mt-2 space-y-2.5">
        {sorted.map((n) => (
          <li key={n.option}>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={letter}>{n.option}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  n.tempting
                    ? "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200"
                    : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                }`}
              >
                {t(n.tempting ? "optionTempting" : "optionRuledOut")}
              </span>
              {isPicked(n) ? (
                <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:bg-red-500/10 dark:text-red-200">
                  {t("optionYours")}
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 text-[13px] leading-relaxed text-zinc-700 dark:text-zinc-200">{n.note}</p>
          </li>
        ))}
        {unmentioned.length ? (
          <li className="flex flex-wrap items-center gap-1.5">
            <span className={letter}>{unmentioned.join(", ")}</span>
            <span className="text-[13px] text-zinc-500 dark:text-zinc-400">{t("optionsNotMentioned")}</span>
          </li>
        ) : null}
      </ul>
    </div>
  );
}

/** Reading, on a large screen: the passage on the left, the question on the right, each scrolling by itself. */
const COLUMN = "lg:max-h-[calc(92dvh-9.5rem)] lg:min-w-0";

export function RedoQuestionCard({
  question,
  onAnswered,
  after,
}: {
  question: RedoQuestion;
  onAnswered: (result: RedoResult) => void;
  /** Shown under the question. */
  after?: ReactNode;
}) {
  const { t } = useMistakesT();
  const kind = redoAnswerKind(question.expected, question.options, question.instruction);
  const segment = `redo-${question.questionNumber}`;
  const letters = optionLetters(question.options);
  const expectedLetters = Array.isArray(question.expected) ? question.expected : [question.expected];
  // A choose-TWO pair: both letters are listed as the answer to each question.
  const pickTwo =
    kind === "letters" && expectedLetters.length === 2 && expectedLetters.every((e) => /^[A-Z]$/i.test(e));

  const [text, setText] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [result, setResult] = useState<RedoResult | null>(null);
  const [showText, setShowText] = useState(question.skill === "reading");
  const [whole, setWhole] = useState(false);
  const focus = question.focus ?? null;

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

  const choices = kind === "tfng" ? [...TFNG] : kind === "yng" ? [...YNNG] : kind === "letters" ? letters : [];

  const notes = question.optionNotes ?? [];
  const unmentioned =
    kind === "letters"
      ? letters.filter(
          (l) => !notes.some((n) => n.option === l) && !expectedLetters.some((e) => e.toUpperCase() === l.toUpperCase()),
        )
      : [];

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

  const split = question.skill === "reading" && Boolean(question.passage);

  return (
    <div className={`flex flex-col gap-3 ${split ? "lg:grid lg:grid-cols-2 lg:items-start lg:gap-4" : ""}`}>
      {/* On a small screen the wrapper is not there: audio, question, passage. */}
      <div className={split ? `contents lg:flex lg:flex-col lg:gap-3 ${COLUMN}` : "contents"}>
        {question.skill === "listening" && question.audio ? (
          <div className="order-1 shrink-0">
            <ClipAudioPlayer
              urls={question.audio.urls}
              startSec={question.audio.startSec}
              endSec={question.audio.endSec}
            />
          </div>
        ) : null}

        {question.passage ? (
          <div className="order-3 rounded-xl border border-zinc-200 bg-white lg:flex lg:min-h-0 lg:flex-col dark:border-zinc-700 dark:bg-zinc-900">
            <button
              type="button"
              onClick={() => setShowText((v) => !v)}
              className="flex w-full shrink-0 cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-xs font-semibold text-zinc-600 dark:text-zinc-300"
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
                className="max-h-[45vh] overflow-y-auto lg:max-h-none lg:min-h-0 lg:flex-1 border-t border-zinc-100 px-3 py-3 dark:border-zinc-800"
              >
                <TextWithEvidence
                  id={`${segment}-passage`}
                  text={question.passage}
                  evidence={result ? question.evidence : null}
                  focus={focus}
                  whole={whole}
                />
              </div>
            ) : null}
            {showText && focus ? (
              <button
                type="button"
                onClick={() => setWhole((v) => !v)}
                className="w-full shrink-0 cursor-pointer border-t border-zinc-100 px-3 py-2 text-center text-xs font-semibold text-zinc-500 hover:text-zinc-800 dark:border-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
              >
                {t(whole ? "showFocusOnly" : "showWholePassage")}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className={`order-2 space-y-3 ${split ? `lg:overflow-y-auto ${COLUMN}` : ""}`}>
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
            <div className="mb-2 text-xs italic text-zinc-500 dark:text-zinc-400">
              <StudyText id={`${segment}-instruction`}>{question.instruction}</StudyText>
            </div>
          ) : null}
          {question.notes ? (
            <NotesBlock
              notes={question.notes}
              q={question.questionNumber}
              result={result}
              expected={formatExpected(question.expected)}
            />
          ) : question.questionText ? (
            <div className="text-[15px] font-medium leading-relaxed text-zinc-900 dark:text-zinc-50">
              <StudyText id={`${segment}-question`}>{question.questionText}</StudyText>
            </div>
          ) : (
            <p className="text-sm text-zinc-500">{t("openTestToSee", { n: question.questionNumber })}</p>
          )}
          {question.options && kind !== "tfng" && kind !== "yng" ? (
            <div className="mt-2 whitespace-pre-line rounded-lg bg-zinc-50 px-3 py-2 text-sm leading-relaxed text-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-200">
              <StudyText id={`${segment}-options`}>{question.options}</StudyText>
            </div>
          ) : null}

          {optionsElsewhere ? <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">{t("mapHint")}</p> : null}

          <div className="mt-3">
            {choices.length > 0 ? (
              <>
                {pickTwo && !result ? <p className="mb-1.5 text-xs text-zinc-500">{t("pickTwo")}</p> : null}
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
              {!result.correct ? (
                <p className="mt-0.5 text-xs opacity-80">{t("yourAnswer", { answer: result.answer })}</p>
              ) : null}
              {question.evidence ? (
                <p className="mt-2 border-l-2 border-current/30 pl-2 text-[13px] italic leading-relaxed opacity-90">
                  “{collapse(question.evidence)}”
                </p>
              ) : null}
            </div>
          ) : null}

          {result && notes.length > 0 ? (
            <OptionNotes notes={notes} picked={picked} unmentioned={unmentioned} />
          ) : null}
        </div>
        {after}
      </div>
    </div>
  );
}
