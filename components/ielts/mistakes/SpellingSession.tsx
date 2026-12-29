"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, ChevronDown, Loader2, Pause, Play, Square, Volume2, X } from "lucide-react";
import { authFetch } from "@/lib/auth-context";
import {
  letterDiff,
  drillTranscript,
  PART1_ROUND_SIZE,
  makePart1Round,
  part1Correct,
  spellingTraps,
  type Part1Drill,
  type SpellingItem,
  type SpellingTrap,
} from "@/lib/ielts-mistakes/spelling";
import { dialogueVoices, speakEnglish, stopSpeaking } from "@/components/ielts/mistakes/speak";
import { buildDialogueAudio, type DialogueAudio, type DialogueSegment } from "@/components/ielts/mistakes/dialogue-audio";
import { ClipAudioPlayer } from "@/components/ielts/mistakes/ClipAudioPlayer";
import { ModalShell, btnPrimary, inputClass } from "@/components/ielts/mistakes/mistake-ui";
import { countBefore, type DayResults } from "@/components/ielts/mistakes/day-results";
import { useMistakesT } from "@/components/ielts/mistakes/mistakes-i18n";

/**
 * Spelling practice: the day's Listening Part 1 round (spelt names, codes, numbers,
 * word endings), then the due words the user got wrong in their own tests.
 */
export function SpellingSession({
  answered,
  rightBefore,
  wordsLeft,
  onAnswered,
  onWordsDone,
  onClose,
}: {
  /** Round questions already answered today: the round goes on from there, or straight to the words. */
  answered: number;
  /** How many of those were right. */
  rightBefore: number;
  wordsLeft: number;
  /** Questions answered, and how many of them right, today. */
  onAnswered: (n: number, right: number) => void;
  onWordsDone: () => void;
  onClose: () => void;
}) {
  const { t } = useMistakesT();
  const [step, setStep] = useState<"drill" | "words">(answered >= PART1_ROUND_SIZE ? "words" : "drill");
  useEffect(() => stopSpeaking, []);
  return (
    <ModalShell title={step === "words" ? t("spellingModeWords") : t("spellingTitle")} onClose={onClose}>
      {step === "words" ? (
        <WordsRound limit={wordsLeft} onFinished={onWordsDone} onClose={onClose} />
      ) : (
        <DrillRound
          start={answered}
          startRight={rightBefore}
          onAnswered={onAnswered}
          onNext={wordsLeft > 0 ? () => setStep("words") : null}
          onClose={onClose}
        />
      )}
    </ModalShell>
  );
}

function useFocusOnChange(dep: unknown) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, [dep]);
  return ref;
}

const inputProps = {
  autoComplete: "off",
  autoCapitalize: "off",
  autoCorrect: "off",
  spellCheck: false,
} as const;

function ResultLine({ ok, answer }: { ok: boolean; answer: string }) {
  const { t } = useMistakesT();
  return (
    <p
      className={`flex items-center gap-1.5 text-sm font-semibold ${
        ok ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"
      }`}
    >
      {ok ? <Check className="h-4 w-4" aria-hidden /> : <X className="h-4 w-4" aria-hidden />}
      {ok ? t("correct") : t("correctIs", { word: answer })}
    </p>
  );
}

function WordsRound({
  limit,
  onFinished,
  onClose,
}: {
  limit: number;
  onFinished: () => void;
  onClose: () => void;
}) {
  const { t } = useMistakesT();
  const [items, setItems] = useState<SpellingItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [index, setIndex] = useState(0);
  const [text, setText] = useState("");
  const [result, setResult] = useState<boolean | null>(null);
  const [wrong, setWrong] = useState<string[]>([]);
  /** Words answered earlier today: the count and the result go on from there. */
  const [doneBefore, setDoneBefore] = useState(0);
  const item = items?.[index] ?? null;
  const total = doneBefore + (items?.length ?? 0);
  const inputRef = useFocusOnChange(item?.id);

  useEffect(() => {
    let cancelled = false;
    const since = new Date();
    since.setHours(0, 0, 0, 0);
    void authFetch(`/api/ielts-mistakes/spelling?limit=${limit}&since=${encodeURIComponent(since.toISOString())}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((data: { items: SpellingItem[]; before?: DayResults<string> }) => {
        if (cancelled) return;
        if (data.before) {
          setDoneBefore(countBefore(data.before));
          setWrong(data.before.missed);
        }
        setItems(data.items);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [limit]);

  const [speed, setSpeed] = useSpeechSpeed();

  if (failed) {
    return <p className="py-8 text-center text-sm text-rose-600 dark:text-rose-400">{t("spellingLoadFailed")}</p>;
  }
  if (!items) {
    return (
      <div className="flex flex-col items-center gap-3 py-10 text-sm text-zinc-500 dark:text-zinc-400">
        <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
        {t("spellingLoading")}
      </div>
    );
  }
  if (!item) {
    return (
      <div className="py-6 text-center">
        <p className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
          {total
            ? t("spellingScore", { right: total - wrong.length, total })
            : t("spellingNoneDue")}
        </p>
        {wrong.length ? (
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">
            {t("spellingNeedsWork")}
            <span className="font-semibold">{wrong.join(", ")}</span>
          </p>
        ) : total ? (
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">{t("spellingPerfect")}</p>
        ) : null}
        <p className="mx-auto mt-3 max-w-sm text-xs text-zinc-500 dark:text-zinc-400">{t("spellingSrsHint")}</p>
        <button type="button" className={`${btnPrimary} mt-5`} onClick={onClose}>
          {t("close")}
        </button>
      </div>
    );
  }

  const check = () => {
    if (result !== null || !text.trim()) return;
    const ok = text.trim().toLowerCase() === item.word.trim().toLowerCase();
    setResult(ok);
    if (index + 1 === items.length) onFinished();
    if (!ok) setWrong((w) => [...w, item.word]);
    void authFetch("/api/ielts-mistakes/spelling", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, correct: ok }),
    }).catch(() => undefined);
  };

  const next = () => {
    setText("");
    setResult(null);
    setIndex((i) => i + 1);
  };

  const wordRe = new RegExp(`\\b${item.word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");

  const wroteInTest = item.wrote && item.wrote.toLowerCase() !== item.word.toLowerCase() ? item.wrote : "";

  return (
    <div className="space-y-4">
      <RoundHeader
        index={doneBefore + index}
        total={total}
        label={item.label}
      />

      <div className="rounded-2xl border border-zinc-200 bg-white px-4 py-3.5 dark:border-zinc-700 dark:bg-zinc-900">
        {item.question ? (
          <p className="text-[15px] leading-relaxed text-zinc-800 dark:text-zinc-100">
            <QuestionWithGap question={item.question} answer={result !== null ? item.word : null} />
          </p>
        ) : (
          <p className="text-sm text-zinc-600 dark:text-zinc-300">{t("spellingPrompt")}</p>
        )}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs">
          {wroteInTest ? (
            <span className="rounded-full bg-rose-50 px-2 py-0.5 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
              {t("spellingYouWrote")} <span className="font-semibold line-through">{wroteInTest}</span>
            </span>
          ) : null}
          <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
            {letterHint(item.word, t)}
          </span>
          {item.streak > 0 ? (
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
              {t("spellingStreak", { n: item.streak })}
            </span>
          ) : null}
        </div>
      </div>

      {item.audio ? (
        <ClipAudioPlayer
          key={item.id}
          urls={item.audio.urls}
          startSec={item.audio.startSec}
          endSec={item.audio.endSec}
          autoPlay
          extra={
            <button
              type="button"
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-600 transition hover:border-zinc-300 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:text-white"
              onClick={() => void speakEnglish(item.word, speed)}
            >
              <Volume2 className="h-3 w-3" aria-hidden /> {t("spellingWordOnly")}
            </button>
          }
        />
      ) : (
        // Without the test's own audio, the word is read aloud (at once, and on demand).
        <SpeakControl
          playKey={item.id}
          play={() => speakEnglish(item.word, speed)}
          speed={speed}
          onSpeed={setSpeed}
        />
      )}

      <AnswerRow
        inputRef={inputRef}
        value={text}
        onChange={setText}
        result={result}
        placeholder={t("spellingPlaceholder")}
        onCheck={check}
        onNext={next}
        nextLabel={index + 1 < items.length ? t("nextWord") : t("seeResult")}
      />

      {result !== null ? (
        <div className="space-y-3">
          <ResultLine ok={result} answer={item.word} />
          {!result ? <DiffView word={item.word} wrote={text.trim()} /> : null}
          {item.sentence ? (
            <p className="rounded-xl bg-zinc-50 px-3.5 py-2.5 text-sm leading-relaxed text-zinc-600 dark:bg-zinc-800/50 dark:text-zinc-300">
              <SentenceWithWord sentence={item.sentence} re={wordRe} />
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** "3/12", a thin progress bar, and where the item comes from. */
function RoundHeader({ index, total, label }: { index: number; total: number; label: string }) {
  return (
    <div className="flex items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400">
      <span className="shrink-0 font-semibold tabular-nums text-zinc-700 dark:text-zinc-200">
        {index + 1}/{total}
      </span>
      <div className="h-1 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
        <div className="h-full rounded-full bg-rose-500 transition-all" style={{ width: `${(index / Math.max(1, total)) * 100}%` }} />
      </div>
      {label ? <span className="shrink-0 truncate">{label}</span> : null}
    </div>
  );
}

const SPEECH_SPEEDS = [0.7, 0.8, 0.9, 1, 1.1] as const;

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * The drill's dialogue as one seekable clip: play / pause, a seek bar, −/+ 5 s
 * and the speed. Plays by itself once ready.
 */
function DialoguePlayer({
  build,
  speed,
  onSpeed,
}: {
  build: () => Promise<DialogueAudio>;
  speed: number;
  onSpeed: (v: number) => void;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [src, setSrc] = useState<DialogueAudio | null>(null);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const buildRef = useRef(build);
  useLayoutEffect(() => {
    buildRef.current = build;
  }, [build]);

  useEffect(() => {
    let cancelled = false;
    setSrc(null);
    setFailed(false);
    setTime(0);
    void buildRef
      .current()
      .then((r) => {
        if (!cancelled) setSrc(r);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!src || !audio) return;
    audio.defaultPlaybackRate = speed;
    audio.playbackRate = speed;
  }, [src, speed]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!src || !audio) return;
    audio.currentTime = 0;
    void audio.play().catch(() => setPlaying(false));
    return () => audio.pause();
  }, [src]);

  const seek = (sec: number) => {
    const audio = audioRef.current;
    if (!audio || !src) return;
    audio.currentTime = Math.max(0, Math.min(src.duration, sec));
    setTime(audio.currentTime);
  };
  const toggle = () => {
    const audio = audioRef.current;
    if (!audio || !src) return;
    if (playing) audio.pause();
    else {
      if (audio.ended || audio.currentTime >= src.duration - 0.05) audio.currentTime = 0;
      void audio.play().catch(() => setPlaying(false));
    }
  };
  const duration = src?.duration ?? 0;
  const pct = duration ? Math.min(100, (time / duration) * 100) : 0;
  const chip =
    "inline-flex shrink-0 items-center gap-1 rounded-full border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-600 transition hover:border-zinc-300 hover:text-zinc-900 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:text-white";

  if (failed) {
    return <p className="rounded-2xl bg-rose-50 px-3 py-2.5 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">Audio failed.</p>;
  }
  return (
    <div className="rounded-2xl border border-zinc-200 bg-zinc-50/70 px-3 py-2.5 dark:border-zinc-700 dark:bg-zinc-800/40">
      {src ? (
        <audio
          ref={audioRef}
          src={src.url}
          preload="auto"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        />
      ) : null}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={toggle}
          disabled={!src}
          aria-label={playing ? "Pause" : "Play"}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-600 text-white shadow-sm transition hover:bg-rose-700 active:scale-95 disabled:opacity-70 dark:bg-rose-500 dark:hover:bg-rose-400"
        >
          {!src ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : playing ? (
            <Pause className="h-4 w-4 fill-current" aria-hidden />
          ) : (
            <Play className="ml-0.5 h-4 w-4 fill-current" aria-hidden />
          )}
        </button>
        <div className="relative h-6 flex-1">
          <div className="pointer-events-none absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700">
            <div className="absolute inset-y-0 left-0 rounded-full bg-rose-500" style={{ width: `${pct}%` }} />
          </div>
          <input
            type="range"
            min={0}
            max={duration || 1}
            step={0.1}
            value={Math.min(time, duration || 1)}
            disabled={!src}
            onChange={(e) => seek(Number(e.target.value))}
            aria-label="Seek"
            className="absolute inset-0 h-6 w-full cursor-pointer appearance-none bg-transparent disabled:cursor-default [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-rose-600 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-rose-600 [&::-webkit-slider-thumb]:shadow"
          />
        </div>
        <span className="shrink-0 text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
          {fmtTime(time)} / {fmtTime(duration)}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 pl-[52px]">
        <button type="button" className={chip} disabled={!src} onClick={() => seek(time - 5)}>
          −5s
        </button>
        <button type="button" className={chip} disabled={!src} onClick={() => seek(time + 5)}>
          +5s
        </button>
        <label className="relative ml-auto shrink-0">
          <span className="sr-only">Speed</span>
          <select
            value={speed}
            onChange={(e) => onSpeed(Number(e.target.value))}
            className="cursor-pointer appearance-none rounded-full border border-zinc-200 bg-white py-1 pl-3 pr-7 text-xs font-semibold tabular-nums text-zinc-700 outline-none transition hover:border-zinc-300 focus:ring-2 focus:ring-rose-200 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
          >
            {SPEECH_SPEEDS.map((v) => (
              <option key={v} value={v}>
                {v}×
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" aria-hidden />
        </label>
      </div>
    </div>
  );
}
/** "-2": speeds saved for the earlier, faster voice no longer fit. */
const SPEECH_SPEED_KEY = "ielts-spelling-speed-2";

/** The voice speed chosen in the dropdown, kept between visits. */
function useSpeechSpeed(): [number, (v: number) => void] {
  const [speed, setSpeed] = useState(1);
  useEffect(() => {
    const saved = Number(window.localStorage.getItem(SPEECH_SPEED_KEY));
    if ((SPEECH_SPEEDS as readonly number[]).includes(saved)) setSpeed(saved);
  }, []);
  return [
    speed,
    (v: number) => {
      setSpeed(v);
      window.localStorage.setItem(SPEECH_SPEED_KEY, String(v));
    },
  ];
}

/**
 * Play / stop for spoken text, with a speed dropdown. Plays by itself each
 * time `playKey` changes (a new word or drill).
 */
function SpeakControl({
  playKey,
  play,
  speed,
  onSpeed,
}: {
  playKey: string;
  play: () => Promise<void>;
  speed: number;
  onSpeed: (v: number) => void;
}) {
  const [speaking, setSpeaking] = useState(false);
  const playRef = useRef(play);
  useLayoutEffect(() => {
    playRef.current = play;
  }, [play]);
  const runRef = useRef(0);

  const start = () => {
    const run = ++runRef.current;
    setSpeaking(true);
    void playRef.current().finally(() => {
      if (runRef.current === run) setSpeaking(false);
    });
  };
  const stop = () => {
    runRef.current += 1;
    stopSpeaking();
    setSpeaking(false);
  };

  useEffect(() => {
    const timer = window.setTimeout(start, 250);
    return () => window.clearTimeout(timer);
  }, [playKey]);

  return (
    <div className="flex items-center gap-3 rounded-2xl border border-zinc-200 bg-zinc-50/70 py-2 pl-2 pr-2.5 dark:border-zinc-700 dark:bg-zinc-800/40">
      <button
        type="button"
        onClick={speaking ? stop : start}
        aria-label={speaking ? "Stop" : "Play"}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-600 text-white shadow-sm transition hover:bg-rose-700 active:scale-95 dark:bg-rose-500 dark:hover:bg-rose-400"
      >
        {speaking ? <Square className="h-3.5 w-3.5 fill-current" aria-hidden /> : <Play className="ml-0.5 h-4 w-4 fill-current" aria-hidden />}
      </button>
      <div className="flex h-6 flex-1 items-center gap-[3px]" aria-hidden>
        {WAVE.map((h, i) => (
          <span
            key={i}
            className={`w-[3px] rounded-full transition-colors ${
              speaking ? "animate-pulse bg-rose-400 dark:bg-rose-400/80" : "bg-zinc-300 dark:bg-zinc-600"
            }`}
            style={{ height: `${h}%`, animationDelay: `${(i % 6) * 120}ms` }}
          />
        ))}
      </div>
      <label className="relative shrink-0">
        <span className="sr-only">Speed</span>
        <select
          value={speed}
          onChange={(e) => onSpeed(Number(e.target.value))}
          className="cursor-pointer appearance-none rounded-full border border-zinc-200 bg-white py-1 pl-3 pr-7 text-xs font-semibold tabular-nums text-zinc-700 outline-none transition hover:border-zinc-300 focus:ring-2 focus:ring-rose-200 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
        >
          {SPEECH_SPEEDS.map((v) => (
            <option key={v} value={v}>
              {v}×
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" aria-hidden />
      </label>
    </div>
  );
}

/** Bar heights (%) of the little sound wave. */
const WAVE = [30, 55, 80, 45, 95, 60, 35, 70, 90, 50, 30, 65, 85, 40, 75, 55, 35, 60, 80, 45, 30, 50];


/** The answer box and its button on one line: Check, then Next. Enter does both. */
function AnswerRow({
  inputRef,
  value,
  onChange,
  result,
  placeholder,
  onCheck,
  onNext,
  nextLabel,
}: {
  inputRef: React.RefObject<HTMLInputElement | null>;
  value: string;
  onChange: (v: string) => void;
  result: boolean | null;
  placeholder: string;
  onCheck: () => void;
  onNext: () => void;
  nextLabel: string;
}) {
  const { t } = useMistakesT();
  const tone =
    result === null
      ? ""
      : result
        ? "!border-emerald-400 !bg-emerald-50/60 dark:!bg-emerald-500/10"
        : "!border-rose-400 !bg-rose-50/60 dark:!bg-rose-500/10";
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (result === null) onCheck();
        else onNext();
      }}
    >
      <input
        ref={inputRef}
        className={`${inputClass} flex-1 py-2.5 text-base ${tone}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        readOnly={result !== null}
        placeholder={placeholder}
        {...inputProps}
      />
      <button type="submit" className={`${btnPrimary} shrink-0 px-5`} disabled={result === null && !value.trim()}>
        {result === null ? t("check") : nextLabel}
      </button>
    </form>
  );
}

/** "11 letters" (or "11 letters, 2 words"): how long the answer is, not what it is. */
function letterHint(word: string, t: ReturnType<typeof useMistakesT>["t"]): string {
  const words = word.trim().split(/\s+/);
  const n = word.replace(/[^a-z]/gi, "").length;
  return words.length > 1 ? t("spellingLettersWords", { n, w: words.length }) : t("spellingLetters", { n });
}

/** The question with its gap drawn as a box; after checking, the answer fills it. */
function QuestionWithGap({ question, answer }: { question: string; answer: string | null }) {
  const parts = question.split("____");
  return (
    <>
      {parts.map((p, i) => (
        <span key={i}>
          {p}
          {i < parts.length - 1 ? (
            answer ? (
              <span className="mx-0.5 rounded bg-emerald-100 px-1.5 font-semibold text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200">
                {answer}
              </span>
            ) : (
              <span className="mx-0.5 inline-block w-20 border-b-2 border-dashed border-zinc-400 align-baseline" aria-label="gap" />
            )
          ) : null}
        </span>
      ))}
    </>
  );
}

function SentenceWithWord({ sentence, re }: { sentence: string; re: RegExp }) {
  const m = re.exec(sentence);
  if (!m) return <>{sentence}</>;
  return (
    <>
      {sentence.slice(0, m.index)}
      <mark className="rounded bg-amber-100 px-0.5 font-semibold text-zinc-900 dark:bg-amber-400/25 dark:text-amber-100">
        {m[0]}
      </mark>
      {sentence.slice(m.index + m[0].length)}
    </>
  );
}

/** The right spelling with the slips marked: letters left out, letters added, letters swapped. */
function DiffView({ word, wrote }: { word: string; wrote: string }) {
  const { t } = useMistakesT();
  const parts = letterDiff(word, wrote);
  const traps = spellingTraps(word, wrote);
  return (
    <div className="space-y-2">
      <p className="font-mono text-xl tracking-wide">
        {parts.map((p, i) =>
          p.kind === "same" ? (
            <span key={i} className="text-zinc-800 dark:text-zinc-100">
              {p.text}
            </span>
          ) : p.kind === "missing" ? (
            <span
              key={i}
              title={t("spellingDiffMissing")}
              className="rounded bg-emerald-100 font-bold text-emerald-800 underline decoration-2 dark:bg-emerald-500/20 dark:text-emerald-200"
            >
              {p.text}
            </span>
          ) : p.kind === "wrong" ? (
            <span
              key={i}
              title={t("spellingDiffWrong", { wrote: p.wrote ?? "" })}
              className="rounded bg-amber-100 font-bold text-amber-900 dark:bg-amber-500/20 dark:text-amber-100"
            >
              {p.text}
            </span>
          ) : (
            <span key={i} title={t("spellingDiffExtra")} className="text-rose-500 line-through">
              {p.wrote}
            </span>
          ),
        )}
      </p>
      <p className="text-[11px] text-zinc-400">{t("spellingDiffLegend")}</p>
      {traps.length ? (
        <div className="flex flex-wrap gap-1.5">
          {traps.map((trap) => (
            <span
              key={trap}
              className="rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-800 ring-1 ring-sky-200 dark:bg-sky-500/10 dark:text-sky-200 dark:ring-sky-500/30"
            >
              {t(`trap_${trap}` as `trap_${SpellingTrap}`)}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Pauses between spelt letters, between the groups of a phone number, between turns. */
const LETTER_PAUSE_MS = 420;
const GROUP_PAUSE_MS = 600;
const TURN_PAUSE_MS = 850;

/**
 * The drill as pieces to join, each turn in its speaker's voice. Every spelt letter
 * is its own piece: read in one go, the voice runs letters together unevenly.
 */
function drillSegments(drill: Part1Drill): DialogueSegment[] {
  const { main, other } = dialogueVoices();
  return drill.lines.flatMap((line) => {
    const parts = line.text.split("... ");
    const pause = drill.kind === "phone" ? GROUP_PAUSE_MS : LETTER_PAUSE_MS;
    return parts.map((part, i) => ({
      text: /[.?!]$/.test(part) ? part : `${part}.`,
      accent: line.who === "caller" ? ("en-GB" as const) : ("en-AU" as const),
      kokoroVoice: line.who === "caller" ? main : other,
      pauseAfterMs: i < parts.length - 1 ? pause : TURN_PAUSE_MS,
    }));
  });
}

function DrillRound({
  start,
  startRight,
  onAnswered,
  onNext,
  onClose,
}: {
  /** Answered earlier today. */
  start: number;
  startRight: number;
  onAnswered: (n: number, right: number) => void;
  /** Goes on to today's words; null when there are none. */
  onNext: (() => void) | null;
  onClose: () => void;
}) {
  const { t } = useMistakesT();
  const [drills] = useState<Part1Drill[]>(makePart1Round);
  const [index, setIndex] = useState(start);
  const [text, setText] = useState("");
  const [result, setResult] = useState<boolean | null>(null);
  const [right, setRight] = useState(startRight);
  const drill = drills[index] ?? null;
  const inputRef = useFocusOnChange(`${index}-${drills.length}-${drills[0]?.answer}`);

  const [speed, setSpeed] = useSpeechSpeed();
  // Make the next drill's audio while this one is being answered.
  const upcoming = drills[index + 1];
  useEffect(() => {
    if (upcoming) void buildDialogueAudio(drillSegments(upcoming)).catch(() => undefined);
  }, [upcoming]);


  if (!drill) {
    return (
      <div className="py-6 text-center">
        <p className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
          {t("spellingScore", { right, total: drills.length })}
        </p>
        <div className="mt-5 flex justify-center gap-2">
          <button type="button" className={btnPrimary} onClick={onNext ?? onClose}>
            {onNext ? t("spellingModeWords") : t("close")}
          </button>
        </div>
      </div>
    );
  }

  const check = () => {
    if (result !== null || !text.trim()) return;
    const ok = part1Correct(drill, text);
    setResult(ok);
    const rightNow = right + (ok ? 1 : 0);
    setRight(rightNow);
    onAnswered(index + 1, rightNow);
  };
  const next = () => {
    setText("");
    setResult(null);
    setIndex((i) => i + 1);
  };

  return (
    <div className="space-y-4">
      <RoundHeader index={index} total={drills.length} label={t(`drill_${drill.kind}` as `drill_${Part1Drill["kind"]}`)} />
      {drill.question ? (
        <p className="rounded-2xl border border-zinc-200 bg-white px-4 py-3.5 text-[15px] leading-relaxed text-zinc-800 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
          <QuestionWithGap question={drill.question} answer={result !== null ? drill.answer : null} />
        </p>
      ) : null}
      <DialoguePlayer key={`${index}-${drill.answer}`} build={() => buildDialogueAudio(drillSegments(drill))} speed={speed} onSpeed={setSpeed} />
      <AnswerRow
        inputRef={inputRef}
        value={text}
        onChange={setText}
        result={result}
        placeholder={t(`drillPlaceholder_${drill.kind}` as `drillPlaceholder_${Part1Drill["kind"]}`)}
        onCheck={check}
        onNext={next}
        nextLabel={index + 1 < drills.length ? t("quizNext") : t("seeResult")}
      />
      {result !== null ? (
        <div className="space-y-2">
          <ResultLine ok={result} answer={drill.answer} />
          {!result && (drill.kind === "name" || drill.kind === "ending") ? <DiffView word={drill.answer} wrote={text.trim()} /> : null}
          {drill.question ? null : <div className="space-y-1 rounded-xl bg-zinc-50 px-3.5 py-2.5 text-sm leading-relaxed dark:bg-zinc-800/50">
            {drillTranscript(drill).map((line, i) => (
              <p
                key={i}
                className={drill.lines[i]!.who === "caller" ? "text-zinc-800 dark:text-zinc-100" : "text-zinc-500 dark:text-zinc-400"}
              >
                {line}
              </p>
            ))}
          </div>}
        </div>
      ) : null}
    </div>
  );
}
