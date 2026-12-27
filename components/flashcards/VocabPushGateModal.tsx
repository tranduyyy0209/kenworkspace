"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Lightbulb, Loader2, X } from "lucide-react";
import { toast } from "react-toastify";
import { authFetch, getAuthToken, useAuthModal } from "@/lib/auth-context";
import { useI18n } from "@/components/i18n-provider";
import { useDailyTasks } from "@/components/daily-tasks/daily-tasks-context";
import { FlashcardSentenceMicButton } from "@/components/flashcards/FlashcardSentenceMicButton";
import { AutoTextarea, ModalShell, btnGhost, btnPrimary } from "@/components/ielts/mistakes/mistake-ui";
import { useMistakesT } from "@/components/ielts/mistakes/mistakes-i18n";
import { VocabYoutubeButton } from "@/components/vocab/VocabYoutubeButton";
import { WordPronounceButton } from "@/components/word-pronounce-button";
import { useSyncedRef } from "@/hooks/use-synced-ref";
import { flashcardHeading, flashcardWordWithoutGloss, formatFlashcardIpa } from "@/lib/flashcard-display";
import {
  normalizeSentenceFeedback,
  sentenceCheckPassesPractice,
  type SentenceCheckResult,
} from "@/lib/flashcard-sentence-feedback";
import { sentenceCountsAsProduction } from "@/lib/flashcard-study-local";
import { diffSentences, type DiffWord } from "@/lib/sentence-diff";
import { sentencesMatchForSuggestion } from "@/lib/sentence-suggestion-match";
import { useWhisperSpeechInput } from "@/lib/use-whisper-speech-input";
import { VOCAB_AI_COUNTER_KEY, VOCAB_AI_DAILY_TARGET } from "@/lib/vocab-ai-daily";
import { plainTextFromMaybeHtml, type VocabGateChallenge } from "@/lib/vocab-gate-challenge";
import { clearVocabGatePopupSnooze } from "@/lib/vocab-gate-in-app-schedule";

type Loaded =
  /** `details`: what the word is missing, still on its way. */
  | { kind: "word"; word: VocabGateChallenge; details?: Promise<Partial<VocabGateChallenge>> }
  | { kind: "none" | "failed" | "signed_out" };
type Fixed = { word: string; sentence: string };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** authFetch that waits for a token still being refreshed right after a page load. */
async function fetchWithRetry(path: string): Promise<Response> {
  let res = await authFetch(path);
  for (let i = 1; i <= 3 && res.status === 401 && getAuthToken(); i++) {
    await sleep(350 * i);
    res = await authFetch(path);
  }
  return res;
}

/** The word asked for (`hint`: from a link or a push), or the next one in line. */
async function fetchWord(hint?: { cardId?: string | null; wordKey?: string | null }): Promise<Loaded> {
  try {
    const qs = new URLSearchParams();
    if (hint?.cardId?.trim()) qs.set("cardId", hint.cardId.trim());
    if (hint?.wordKey?.trim()) qs.set("wordKey", hint.wordKey.trim());
    const query = qs.toString();
    if (!query) {
      const ensured = await fetchWithRetry("/api/push/vocab-gate/ensure?force=1");
      if (ensured.status === 401) return { kind: "signed_out" };
    }
    const res = await fetchWithRetry(`/api/push/vocab-gate${query ? `?${query}` : ""}`);
    if (res.status === 401) return { kind: "signed_out" };
    if (!res.ok) return { kind: "failed" };
    const data = (await res.json()) as { pending?: boolean; challenge?: VocabGateChallenge };
    if (!data.pending || !data.challenge?.word?.trim()) return { kind: "none" };
    return { kind: "word", word: data.challenge };
  } catch {
    return { kind: "failed" };
  }
}

/** The part of speech, IPA and example the word is missing (written by the AI, kept on the card). */
async function fetchDetails(c: VocabGateChallenge): Promise<Partial<VocabGateChallenge>> {
  if (hasPartOfSpeech(c) && c.ipa && c.example.trim()) return {};
  try {
    const res = await authFetch("/api/push/vocab-gate/details", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ wordKey: c.wordKey, ...(c.flashcardId ? { cardId: c.flashcardId } : {}) }),
      signal: AbortSignal.timeout(20_000),
    });
    return res.ok ? ((await res.json()) as Partial<VocabGateChallenge>) : {};
  } catch {
    // Nice to have: the word can be practised without them.
    return {};
  }
}

const hasPartOfSpeech = (c: VocabGateChallenge) =>
  Boolean(flashcardHeading(flashcardWordWithoutGloss(c.word), c.partOfSpeech ?? undefined).posLabel);

async function loadWord(hint?: Parameters<typeof fetchWord>[0]): Promise<Loaded> {
  const next = await fetchWord(hint);
  return next.kind === "word" ? { ...next, details: fetchDetails(next.word) } : next;
}

/** Leaves a word out (it does not count for today) and loads the one after it. */
async function skipWord(c: VocabGateChallenge): Promise<Loaded> {
  try {
    const res = await authFetch("/api/push/vocab-gate/skip", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ wordKey: c.wordKey }),
    });
    return res.ok ? await loadWord() : { kind: "failed" };
  } catch {
    return { kind: "failed" };
  }
}

/** "scroll: lướt - to move…" → the short Vietnamese meaning and the English one. */
function splitMeaning(word: string, definition: string): { main: string; more: string } {
  let text = plainTextFromMaybeHtml(definition).trim();
  const prefix = `${word.trim()}:`;
  if (text.toLowerCase().startsWith(prefix.toLowerCase())) text = text.slice(prefix.length).trim();
  const m = /^(.{1,80}?)\s+[-–—]\s+([\s\S]+)$/.exec(text);
  return m ? { main: m[1], more: m[2] } : { main: text, more: "" };
}

function WordCard({ word, filling }: { word: VocabGateChallenge; filling: boolean }) {
  const { t } = useI18n();
  const raw = flashcardWordWithoutGloss(word.word);
  const { lemma, posLabel } = flashcardHeading(raw, word.partOfSpeech ?? undefined);
  const headword = lemma.trim() || raw.trim() || word.word;
  const ipa = formatFlashcardIpa(word.ipa ?? undefined);
  const meaning = splitMeaning(headword, word.definition);
  const example = plainTextFromMaybeHtml(word.example).trim();
  const iconClass =
    "!h-8 !w-8 !rounded-lg !border-0 !bg-transparent !shadow-none hover:!bg-zinc-100 dark:hover:!bg-zinc-800";

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white px-4 py-3.5 dark:border-zinc-700 dark:bg-zinc-900">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-lg font-bold leading-snug text-zinc-900 dark:text-zinc-50">{headword}</p>
          {posLabel || ipa ? (
            <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
              {posLabel ? (
                <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                  {posLabel}
                </span>
              ) : null}
              {ipa}
            </p>
          ) : filling ? (
            <span className="mt-1.5 block h-4 w-28 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800" />
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <WordPronounceButton text={headword} label={t("pronounceWord")} headwordOnly className={iconClass} />
          <VocabYoutubeButton word={headword} size="sm" className={iconClass} />
        </div>
      </div>
      {meaning.main ? (
        <p className="mt-3 text-[15px] font-medium leading-relaxed text-zinc-800 dark:text-zinc-100">{meaning.main}</p>
      ) : null}
      {meaning.more ? (
        <p className="mt-0.5 text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">{meaning.more}</p>
      ) : null}
      {example ? (
        <p className="mt-3 border-l-2 border-zinc-200 pl-3 text-sm italic leading-relaxed text-zinc-600 dark:border-zinc-700 dark:text-zinc-300">
          {example}
        </p>
      ) : filling ? (
        <span className="mt-3 block h-5 w-4/5 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800" />
      ) : null}
    </div>
  );
}

function DiffLine({ words, tone }: { words: DiffWord[]; tone: "before" | "after" }) {
  const mark =
    tone === "before"
      ? "text-rose-700 line-through decoration-rose-400 dark:text-rose-300"
      : "rounded bg-emerald-100 px-0.5 font-semibold text-emerald-900 dark:bg-emerald-500/25 dark:text-emerald-100";
  return (
    <>
      {words.map((w, i) => (
        <span key={i}>
          {i ? " " : ""}
          {w.changed ? <span className={mark}>{w.text}</span> : w.text}
        </span>
      ))}
    </>
  );
}

/** The verdict, the sentence before and after, and why. */
function Feedback({ sentence, result }: { sentence: string; result: SentenceCheckResult }) {
  const { t } = useMistakesT();
  const passed = sentenceCheckPassesPractice(result.status);
  const diff = diffSentences(sentence, result.corrected);
  const differs = Boolean(result.corrected) && [...diff.before, ...diff.after].some((w) => w.changed);
  const notes = [result.spelling, result.grammar, result.tip].filter(Boolean);

  return (
    <div className="space-y-2 text-sm leading-relaxed" aria-live="polite">
      <p
        className={`flex items-start gap-1.5 font-semibold ${
          passed ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"
        }`}
      >
        {passed ? (
          <Check className="mt-1 h-4 w-4 shrink-0" aria-hidden />
        ) : (
          <X className="mt-1 h-4 w-4 shrink-0" aria-hidden />
        )}
        <span>{t(result.status === "good" ? "rightAnswer" : passed ? "wordsMinor" : "wordsWrong")}</span>
      </p>
      <div className="space-y-2 rounded-xl border border-zinc-200 px-3 py-2.5 dark:border-zinc-700">
        <div>
          <p className="text-xs font-semibold text-zinc-400">{t("wordsYours")}</p>
          <p className="text-[15px] text-zinc-700 dark:text-zinc-200">
            {differs ? <DiffLine words={diff.before} tone="before" /> : sentence}
          </p>
        </div>
        {differs ? (
          <div>
            <p className="text-xs font-semibold text-zinc-400">
              {t(result.status === "good" ? "wordsNatural" : "wordsFixed")}
            </p>
            <p className="text-[15px] text-zinc-900 dark:text-zinc-50">
              <DiffLine words={diff.after} tone="after" />
            </p>
          </div>
        ) : null}
      </div>
      {notes.length ? (
        <div className="flex items-start gap-1.5 rounded-xl bg-zinc-50 px-3 py-2 text-zinc-600 dark:bg-zinc-800/50 dark:text-zinc-300">
          <Lightbulb className="mt-1 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden />
          <div className="space-y-1">
            {notes.map((n, i) => (
              <p key={i}>{n}</p>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** One word: write a sentence, read the corrections, then the next word. */
function WordStep({
  word,
  filling,
  last,
  onPassed,
  onNext,
  onSkip,
}: {
  word: VocabGateChallenge;
  filling: boolean;
  last: boolean;
  onPassed: (count: number | undefined, fixed: Fixed | null) => void;
  onNext: () => void;
  onSkip: () => void;
}) {
  const { t } = useMistakesT();
  const { t: tApp } = useI18n();
  const [text, setText] = useState("");
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [checked, setChecked] = useState<{ sentence: string; result: SentenceCheckResult } | null>(null);
  const busyRef = useRef(false);
  const inputRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const passed = checked !== null && sentenceCheckPassesPractice(checked.result.status);

  useEffect(() => {
    if (passed) nextRef.current?.focus();
    else if (!checking) inputRef.current?.querySelector("textarea")?.focus();
  }, [passed, checking]);

  const speech = useWhisperSpeechInput({
    targetWord: word.word,
    disabled: checking || passed,
    onAppendFinal: useCallback((chunk: string) => {
      const spoken = chunk.trim();
      if (spoken) setText((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
    }, []),
  });

  const toggleMic = () => {
    if (!speech.supported) toast.info(tApp("voiceNotSupported"));
    else if (!window.isSecureContext) toast.info(tApp("calendarPushUnavailableLoopback"));
    else speech.toggle();
  };

  const submit = async () => {
    const sentence = text.trim();
    if (!sentenceCountsAsProduction(sentence) || busyRef.current || speech.transcribing) return;
    if (speech.busy) speech.stop({ withEndBeep: false });
    // The corrected sentence typed back is right, whatever the AI says the second time.
    const suggested = checked?.result.corrected ?? "";
    const expectedCorrection = sentencesMatchForSuggestion(sentence, suggested) ? suggested : undefined;
    const definition = plainTextFromMaybeHtml(word.definition).trim().slice(0, 2000);
    busyRef.current = true;
    setChecking(true);
    setError("");
    try {
      const res = await authFetch("/api/push/vocab-gate/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sentence,
          expectedCorrection,
          ...(definition ? { definition } : {}),
          ...(word.flashcardId ? { cardId: word.flashcardId } : {}),
          wordKey: word.wordKey,
        }),
      });
      const data = (await res.json()) as Partial<SentenceCheckResult> & { reminderCount?: number; error?: string };
      const result = res.ok ? normalizeSentenceFeedback(data) : null;
      if (!result) {
        setError(data.error || t("wordsCheckFailed"));
        return;
      }
      setChecked({ sentence, result });
      if (sentenceCheckPassesPractice(result.status)) {
        onPassed(
          data.reminderCount,
          result.status === "minor" && result.corrected ? { word: word.word, sentence: result.corrected } : null,
        );
      }
    } catch {
      setError(t("wordsCheckFailed"));
    } finally {
      busyRef.current = false;
      setChecking(false);
    }
  };

  return (
    <>
      <WordCard word={word} filling={filling} />
      {checked ? <Feedback sentence={checked.sentence} result={checked.result} /> : null}
      {passed ? (
        <button ref={nextRef} type="button" className={`${btnPrimary} w-full py-2.5`} onClick={onNext}>
          {last ? t("seeResult") : t("wordsNext")}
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
            {t(checked ? "wordsAgain" : "wordsAsk")}
          </p>
          <div ref={inputRef} className="relative">
            <AutoTextarea
              value={text}
              maxLength={1200}
              aria-label={t("wordsAsk")}
              placeholder={t("wordsPlaceholder")}
              className="min-h-[5.5rem] pb-3 pr-14 text-[15px]"
              readOnly={checking || speech.transcribing}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void submit();
                }
              }}
            />
            <div className="absolute bottom-3.5 right-2.5">
              <FlashcardSentenceMicButton
                listening={speech.listening}
                transcribing={speech.transcribing}
                disabled={checking || speech.transcribing}
                onToggle={toggleMic}
              />
            </div>
          </div>
          {speech.listening || speech.transcribing ? (
            <p className="text-xs text-rose-600 dark:text-rose-400">
              {tApp(speech.transcribing ? "flashcardSentenceMicTranscribing" : "flashcardSentenceMicListening")}
            </p>
          ) : null}
          {error ? (
            <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">
              {error}
            </p>
          ) : null}
          <button
            type="submit"
            className={`${btnPrimary} w-full py-2.5`}
            disabled={checking || speech.transcribing || !sentenceCountsAsProduction(text)}
          >
            {checking ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            {checking ? t("diaryChecking") : t("check")}
          </button>
          <button
            type="button"
            className={`${btnGhost} w-full py-2 text-sm`}
            disabled={checking || speech.transcribing}
            onClick={() => {
              if (speech.busy) speech.stop({ withEndBeep: false });
              onSkip();
            }}
          >
            {t("wordsSkip")}
          </button>
        </form>
      )}
    </>
  );
}

/**
 * Check words: a sentence with each of the day's words, one after another. Mounted
 * only while open; opened from the Mistake log, a flashcard, a link or a push.
 */
export function VocabPushGateModal({
  onClose,
  urlCardId,
  urlWordKey,
}: {
  onClose: () => void;
  urlCardId?: string | null;
  urlWordKey?: string | null;
}) {
  const { t } = useMistakesT();
  const { openAuthModal } = useAuthModal();
  const { counters, refresh } = useDailyTasks();
  const target = VOCAB_AI_DAILY_TARGET;
  /** From the last answer: the daily counters are refreshed a moment later. */
  const [savedCount, setSavedCount] = useState(0);
  const count = Math.max(counters[VOCAB_AI_COUNTER_KEY] ?? 0, savedCount);
  const [step, setStep] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [passed, setPassed] = useState(false);
  const [finished, setFinished] = useState(false);
  const [fixes, setFixes] = useState<Fixed[]>([]);
  /** The next word, asked for while the corrections are being read. */
  const upcomingRef = useRef<Promise<Loaded> | null>(null);
  const latest = useSyncedRef({ urlCardId, urlWordKey, onClose, openAuthModal });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { urlCardId: cardId, urlWordKey: wordKey } = latest.current;
      const next = await (step === 0 ? loadWord({ cardId, wordKey }) : (upcomingRef.current ?? loadWord()));
      if (cancelled) return;
      upcomingRef.current = null;
      if (next.kind === "signed_out") {
        // The login dialog sits under this one.
        latest.current.onClose();
        latest.current.openAuthModal({ blocking: true });
        return;
      }
      setLoaded(next);
      if (next.kind !== "word") return;
      const details = await next.details;
      if (!cancelled) setLoaded({ kind: "word", word: { ...next.word, ...details } });
    })();
    return () => {
      cancelled = true;
    };
  }, [step, latest]);

  const handlePassed = (serverCount: number | undefined, fixed: Fixed | null) => {
    const now = serverCount ?? count + 1;
    setSavedCount(now);
    setPassed(true);
    if (fixed) setFixes((prev) => [...prev, fixed]);
    clearVocabGatePopupSnooze();
    void refresh();
    if (now < target) upcomingRef.current = loadWord();
  };

  const next = () => {
    if (count >= target) {
      setFinished(true);
      return;
    }
    setLoaded(null);
    setPassed(false);
    setStep((s) => s + 1);
  };

  const skip = (word: VocabGateChallenge) => {
    upcomingRef.current = skipWord(word);
    setLoaded(null);
    setStep((s) => s + 1);
  };

  if (finished) {
    return (
      <ModalShell title={t("tileCheckWordsTitle")} onClose={onClose}>
        <div className="py-6 text-center">
          <p className="text-lg font-bold text-zinc-900 dark:text-zinc-50">{t("doneToday")}</p>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">{t("wordsTally", { n: count })}</p>
          {fixes.length ? (
            <div className="mx-auto mt-4 max-w-md rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-left text-sm dark:border-zinc-700 dark:bg-zinc-800/50">
              <p className="mb-2 text-xs font-semibold text-zinc-500 dark:text-zinc-400">{t("wordsReread")}</p>
              <ul className="space-y-2">
                {fixes.map((f, i) => (
                  <li key={i} className="leading-relaxed text-zinc-700 dark:text-zinc-200">
                    <span className="block text-xs font-semibold text-rose-700 dark:text-rose-300">{f.word}</span>
                    {f.sentence}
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

  // The word on screen: the one just answered, or the one after those done.
  const position = Math.min(target, passed ? count : count + 1);
  return (
    <ModalShell title={`${t("tileCheckWordsTitle")} · ${position}/${target}`} onClose={onClose}>
      <div className="space-y-4">
        <div className="h-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
          <div
            className="h-full rounded-full bg-rose-500 transition-all"
            style={{ width: `${Math.min(1, count / target) * 100}%` }}
          />
        </div>
        {!loaded ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-5 w-5 animate-spin text-zinc-400" aria-hidden />
          </div>
        ) : loaded.kind === "word" ? (
          <WordStep
            key={step}
            word={loaded.word}
            filling={Boolean(loaded.details)}
            last={count >= target}
            onPassed={handlePassed}
            onNext={next}
            onSkip={() => skip(loaded.word)}
          />
        ) : (
          <p className="py-6 text-center text-sm text-zinc-600 dark:text-zinc-300">
            {t(loaded.kind === "none" ? "wordsNone" : "wordsLoadFailed")}
          </p>
        )}
      </div>
    </ModalShell>
  );
}
