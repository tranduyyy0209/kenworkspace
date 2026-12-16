"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Volume2, X } from "lucide-react";
import { speakEnglish } from "@/components/ielts/mistakes/speak";
import { ModalShell, btnPrimary, btnSecondary, inputClass } from "@/components/ielts/mistakes/mistake-ui";
import { useMistakesT } from "@/components/ielts/mistakes/mistakes-i18n";

function shuffle<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Dictation of the words the user misspelled / mis-heard: listen, type, check. */
export function SpellingSession({ words, onClose }: { words: string[]; onClose: () => void }) {
  const { t } = useMistakesT();
  const [queue] = useState(() => shuffle(words));
  const [index, setIndex] = useState(0);
  const [text, setText] = useState("");
  const [result, setResult] = useState<boolean | null>(null);
  const [wrongWords, setWrongWords] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const word = queue[index] ?? null;

  useEffect(() => {
    if (!word) return;
    const t = window.setTimeout(() => void speakEnglish(word, 0.9), 250);
    inputRef.current?.focus();
    return () => window.clearTimeout(t);
  }, [word]);

  const check = () => {
    if (!word || result !== null || !text.trim()) return;
    const ok = text.trim().toLowerCase() === word.toLowerCase();
    setResult(ok);
    if (!ok) setWrongWords((w) => [...w, word]);
  };

  const next = () => {
    setText("");
    setResult(null);
    setIndex((i) => i + 1);
  };

  if (!word) {
    return (
      <ModalShell title={t("spellingTitle")} onClose={onClose}>
        <div className="py-6 text-center">
          <p className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
            {t("spellingScore", { right: queue.length - wrongWords.length, total: queue.length })}
          </p>
          {wrongWords.length ? (
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">
              {t("spellingNeedsWork")}<span className="font-semibold">{wrongWords.join(", ")}</span>
            </p>
          ) : (
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">{t("spellingPerfect")}</p>
          )}
          <button type="button" className={`${btnPrimary} mt-5`} onClick={onClose}>
            {t("close")}
          </button>
        </div>
      </ModalShell>
    );
  }

  return (
    <ModalShell
      title={`${t("spellingTitle")} · ${index + 1}/${queue.length}`}
      onClose={onClose}
      footer={
        result === null ? (
          <button type="button" className={btnPrimary} onClick={check} disabled={!text.trim()}>
            {t("check")}
          </button>
        ) : (
          <button type="button" className={btnPrimary} onClick={next} autoFocus>
            {index + 1 < queue.length ? t("nextWord") : t("seeResult")}
          </button>
        )
      }
    >
      <div className="space-y-4 py-2 text-center">
        <p className="text-sm text-zinc-600 dark:text-zinc-300">{t("spellingPrompt")}</p>
        <button type="button" className={btnSecondary} onClick={() => void speakEnglish(word, 0.9)}>
          <Volume2 className="h-4 w-4" aria-hidden /> {t("listenAgain")}
        </button>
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
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder={t("spellingPlaceholder")}
          />
        </form>
        {result !== null ? (
          <p
            className={`flex items-center justify-center gap-1.5 text-sm font-semibold ${
              result ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"
            }`}
          >
            {result ? <Check className="h-4 w-4" aria-hidden /> : <X className="h-4 w-4" aria-hidden />}
            {result ? t("correct") : t("correctIs", { word })}
          </p>
        ) : null}
      </div>
    </ModalShell>
  );
}
