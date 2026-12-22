"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, Volume2, X } from "lucide-react";
import { authFetch } from "@/lib/auth-context";
import {
  letterDiff,
  makePart1Drill,
  part1Correct,
  spellingTraps,
  type Part1Drill,
  type SpellingItem,
  type SpellingTrap,
} from "@/lib/ielts-mistakes/spelling";
import { speakEnglish } from "@/components/ielts/mistakes/speak";
import { ClipAudioPlayer } from "@/components/ielts/mistakes/ClipAudioPlayer";
import { ModalShell, btnPrimary, btnSecondary, inputClass } from "@/components/ielts/mistakes/mistake-ui";
import { useMistakesT } from "@/components/ielts/mistakes/mistakes-i18n";

/** Part 1 drills in one round. */
const DRILL_COUNT = 8;

type Mode = "words" | "drill";

/** Spelling practice: today's words (spaced review) or a round of Listening Part 1 drills. */
export function SpellingSession({ onClose }: { onClose: () => void }) {
  const { t } = useMistakesT();
  const [mode, setMode] = useState<Mode>("words");
  return (
    <ModalShell title={t("spellingTitle")} onClose={onClose}>
      <div className="mb-4 flex gap-1 rounded-xl bg-zinc-100 p-1 text-sm dark:bg-zinc-800">
        {(["words", "drill"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={`flex-1 rounded-lg px-3 py-1.5 font-semibold transition ${
              mode === m
                ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-50"
                : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
            }`}
          >
            {m === "words" ? t("spellingModeWords") : t("spellingModeDrill")}
          </button>
        ))}
      </div>
      {mode === "words" ? <WordsRound onClose={onClose} /> : <DrillRound onClose={onClose} />}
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
      className={`flex items-center justify-center gap-1.5 text-sm font-semibold ${
        ok ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"
      }`}
    >
      {ok ? <Check className="h-4 w-4" aria-hidden /> : <X className="h-4 w-4" aria-hidden />}
      {ok ? t("correct") : t("correctIs", { word: answer })}
    </p>
  );
}

function WordsRound({ onClose }: { onClose: () => void }) {
  const { t } = useMistakesT();
  const [items, setItems] = useState<SpellingItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [index, setIndex] = useState(0);
  const [text, setText] = useState("");
  const [result, setResult] = useState<boolean | null>(null);
  const [wrong, setWrong] = useState<string[]>([]);
  const item = items?.[index] ?? null;
  const inputRef = useFocusOnChange(item?.id);

  useEffect(() => {
    let cancelled = false;
    void authFetch("/api/ielts-mistakes/spelling")
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((data: { items: SpellingItem[] }) => {
        if (!cancelled) setItems(data.items);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Without the test's own audio, the word is read aloud.
  useEffect(() => {
    if (!item || item.audio) return;
    const timer = window.setTimeout(() => void speakEnglish(item.word, 0.85), 250);
    return () => window.clearTimeout(timer);
  }, [item]);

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
          {items.length
            ? t("spellingScore", { right: items.length - wrong.length, total: items.length })
            : t("spellingNoneDue")}
        </p>
        {wrong.length ? (
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">
            {t("spellingNeedsWork")}
            <span className="font-semibold">{wrong.join(", ")}</span>
          </p>
        ) : items.length ? (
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

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
        <span>
          {index + 1}/{items.length}
          {item.label ? ` · ${item.label}` : item.source === "common" ? ` · ${t("spellingCommon")}` : ""}
        </span>
        {item.streak > 0 ? <span>{t("spellingStreak", { n: item.streak })}</span> : null}
      </div>

      {item.audio ? (
        <div>
          <p className="mb-2 text-sm text-zinc-600 dark:text-zinc-300">{t("spellingPromptClip")}</p>
          <ClipAudioPlayer
            key={item.id}
            urls={item.audio.urls}
            startSec={item.audio.startSec}
            endSec={item.audio.endSec}
            approx={item.audio.approx}
            autoPlay
          />
        </div>
      ) : (
        <p className="text-center text-sm text-zinc-600 dark:text-zinc-300">{t("spellingPrompt")}</p>
      )}

      <div className="flex justify-center">
        <button type="button" className={btnSecondary} onClick={() => void speakEnglish(item.word, 0.85)}>
          <Volume2 className="h-4 w-4" aria-hidden /> {item.audio ? t("spellingWordOnly") : t("listenAgain")}
        </button>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (result === null) check();
          else next();
        }}
      >
        <input
          ref={inputRef}
          className={`${inputClass} text-center text-lg`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={result !== null}
          placeholder={t("spellingPlaceholder")}
          {...inputProps}
        />
      </form>

      {result !== null ? (
        <div className="space-y-3 text-center">
          <ResultLine ok={result} answer={item.word} />
          {!result ? <DiffView word={item.word} wrote={text.trim()} /> : null}
          {item.wrote && item.wrote.toLowerCase() !== item.word.toLowerCase() ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {t("spellingWroteInTest")} <span className="font-semibold line-through">{item.wrote}</span>
            </p>
          ) : null}
          {item.sentence ? (
            <p className="rounded-xl bg-zinc-50 px-4 py-3 text-left text-sm leading-relaxed text-zinc-700 dark:bg-zinc-800/50 dark:text-zinc-200">
              <SentenceWithWord sentence={item.sentence} re={wordRe} />
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="flex justify-end">
        {result === null ? (
          <button type="button" className={btnPrimary} onClick={check} disabled={!text.trim()}>
            {t("check")}
          </button>
        ) : (
          <button type="button" className={btnPrimary} onClick={next}>
            {index + 1 < items.length ? t("nextWord") : t("seeResult")}
          </button>
        )}
      </div>
    </div>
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
        <div className="flex flex-wrap justify-center gap-1.5">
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

const newRound = () => Array.from({ length: DRILL_COUNT }, () => makePart1Drill());

function DrillRound({ onClose }: { onClose: () => void }) {
  const { t } = useMistakesT();
  const [drills, setDrills] = useState<Part1Drill[]>(newRound);
  const [index, setIndex] = useState(0);
  const [text, setText] = useState("");
  const [result, setResult] = useState<boolean | null>(null);
  const [right, setRight] = useState(0);
  const drill = drills[index] ?? null;
  const inputRef = useFocusOnChange(`${index}-${drills.length}-${drills[0]?.spoken}`);

  useEffect(() => {
    if (!drill) return;
    const timer = window.setTimeout(() => void speakEnglish(drill.spoken, 0.9), 250);
    return () => window.clearTimeout(timer);
  }, [drill]);

  if (!drill) {
    return (
      <div className="py-6 text-center">
        <p className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
          {t("spellingScore", { right, total: drills.length })}
        </p>
        <div className="mt-5 flex justify-center gap-2">
          <button
            type="button"
            className={btnSecondary}
            onClick={() => {
              setDrills(newRound());
              setIndex(0);
              setRight(0);
            }}
          >
            {t("drillAgain")}
          </button>
          <button type="button" className={btnPrimary} onClick={onClose}>
            {t("close")}
          </button>
        </div>
      </div>
    );
  }

  const check = () => {
    if (result !== null || !text.trim()) return;
    const ok = part1Correct(drill, text);
    setResult(ok);
    if (ok) setRight((r) => r + 1);
  };
  const next = () => {
    setText("");
    setResult(null);
    setIndex((i) => i + 1);
  };

  return (
    <div className="space-y-4">
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        {index + 1}/{drills.length} · {t(`drill_${drill.kind}` as `drill_${Part1Drill["kind"]}`)}
      </p>
      <p className="text-center text-sm text-zinc-600 dark:text-zinc-300">{t("drillPrompt")}</p>
      <div className="flex justify-center">
        <button type="button" className={btnSecondary} onClick={() => void speakEnglish(drill.spoken, 0.9)}>
          <Volume2 className="h-4 w-4" aria-hidden /> {t("listenAgain")}
        </button>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (result === null) check();
          else next();
        }}
      >
        <input
          ref={inputRef}
          className={`${inputClass} text-center text-lg`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={result !== null}
          placeholder={t(`drillPlaceholder_${drill.kind}` as `drillPlaceholder_${Part1Drill["kind"]}`)}
          {...inputProps}
        />
      </form>
      {result !== null ? (
        <div className="space-y-2 text-center">
          <ResultLine ok={result} answer={drill.answer} />
          {!result && drill.kind === "name" ? <DiffView word={drill.answer} wrote={text.trim()} /> : null}
          <p className="text-xs italic text-zinc-500 dark:text-zinc-400">“{drill.spoken}”</p>
        </div>
      ) : null}
      <div className="flex justify-end">
        {result === null ? (
          <button type="button" className={btnPrimary} onClick={check} disabled={!text.trim()}>
            {t("check")}
          </button>
        ) : (
          <button type="button" className={btnPrimary} onClick={next}>
            {index + 1 < drills.length ? t("quizNext") : t("seeResult")}
          </button>
        )}
      </div>
    </div>
  );
}
