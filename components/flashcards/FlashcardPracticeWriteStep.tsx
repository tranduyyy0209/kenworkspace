"use client";

import { useCallback, useRef, useState } from "react";
import { ChevronRight, Loader2, Sparkles } from "lucide-react";
import { toast } from "react-toastify";
import { authFetch } from "@/lib/auth-context";
import { useI18n } from "@/components/i18n-provider";
import { FlashcardSentenceMicButton } from "@/components/flashcards/FlashcardSentenceMicButton";
import { SentenceFeedbackPanel } from "@/components/flashcards/SentenceFeedbackPanel";
import { useWhisperSpeechInput } from "@/lib/use-whisper-speech-input";
import { cardLemma } from "@/lib/flashcard-quiz";
import { FLASHCARD_DRILL_BODY_CLASS } from "@/lib/flashcard-display";
import type { Flashcard } from "@/lib/flashcard-storage";
import { FlashcardSentenceWordCue } from "@/components/flashcards/FlashcardSentenceWordCue";
import {
  honorAppliedModelCorrection,
  normalizeSentenceFeedback,
  sentenceCheckPassesPractice,
  type SentenceCheckResult,
} from "@/lib/flashcard-sentence-feedback";
import { sentencesMatchForSuggestion } from "@/lib/sentence-suggestion-match";
import { markCardProductionToday } from "@/lib/flashcard-study-local";
import { sentenceCountsAsProduction } from "@/lib/flashcard-study-local";

export type VocabPracticeTarget = {
  word: string;
  definition?: string;
  example?: string;
};

type Props = {
  card?: Flashcard;
  practiceTarget?: VocabPracticeTarget;
  onComplete?: (result: { countsAsCorrect: boolean }) => void;
  onSkip?: () => void;
  vocabGateSubmit?: boolean;
  gateDefinition?: string;
  /** Identifies the word shown in the gate so the server checks THAT word
   *  (not whatever the scheduler has pending). */
  gateCardId?: string | null;
  gateWordKey?: string;
  embeddedInGate?: boolean;
  onGatePassed?: () => void;
  hideWordCue?: boolean;
};

function resolvePracticeTarget(
  card: Flashcard | undefined,
  practiceTarget: VocabPracticeTarget | undefined,
): VocabPracticeTarget {
  if (practiceTarget?.word.trim()) return practiceTarget;
  if (card) {
    return {
      word: cardLemma(card),
      definition: card.definition,
      example: card.example,
    };
  }
  throw new Error("FlashcardPracticeWriteStep requires card or practiceTarget");
}

export function FlashcardPracticeWriteStep({
  card,
  practiceTarget,
  onComplete,
  onSkip,
  vocabGateSubmit = false,
  gateDefinition,
  gateCardId,
  gateWordKey,
  embeddedInGate = false,
  onGatePassed,
  hideWordCue = false,
}: Props) {
  const target = resolvePracticeTarget(card, practiceTarget);
  const isStandaloneVocab = Boolean(practiceTarget) && !card;
  const { t } = useI18n();
  const [text, setText] = useState("");
  const [checking, setChecking] = useState(false);
  const [feedback, setFeedback] = useState<SentenceCheckResult | null>(null);
  const checkInFlight = useRef(false);

  const revealed = feedback !== null;
  const passed = feedback?.status === "good";

  const appendSpeech = useCallback((chunk: string) => {
    const spoken = chunk.trim();
    if (!spoken) return;
    setText((prev) => {
      const base = prev.trim();
      return base ? `${base} ${spoken}` : spoken;
    });
    setFeedback(null);
  }, []);

  const speech = useWhisperSpeechInput({
    targetWord: target.word,
    disabled: checking || (revealed && passed),
    onAppendFinal: appendSpeech,
  });

  const inputLocked = checking || speech.transcribing || (revealed && passed);

  function handleMicToggle() {
    if (!speech.supported) {
      toast.info(t("voiceNotSupported"));
      return;
    }
    if (typeof window !== "undefined" && !window.isSecureContext) {
      toast.info(t("calendarPushUnavailableLoopback"));
      return;
    }
    speech.toggle();
  }

  function resolveExpectedCorrection(
    trimmed: string,
    explicit?: string,
  ): string | undefined {
    const fromArg = explicit?.trim();
    if (fromArg) return fromArg;
    if (
      feedback &&
      feedback.status !== "good" &&
      feedback.corrected.trim() &&
      sentencesMatchForSuggestion(trimmed, feedback.corrected)
    ) {
      return feedback.corrected.trim();
    }
    return undefined;
  }

  async function runCheck(opts?: {
    expectedCorrection?: string;
    /** Use when state may not have flushed yet (e.g. after apply suggestion). */
    sentence?: string;
  }) {
    const trimmed = (opts?.sentence ?? text).trim();
    if (!sentenceCountsAsProduction(trimmed)) return;
    if (checkInFlight.current) return;
    if (speech.busy) speech.stop({ withEndBeep: false });
    const expectedCorrection = resolveExpectedCorrection(
      trimmed,
      opts?.expectedCorrection,
    );
    checkInFlight.current = true;
    setChecking(true);
    setFeedback(null);

    try {
      const res = await authFetch(
        vocabGateSubmit
          ? "/api/push/vocab-gate/submit"
          : "/api/flashcards/check-sentence",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            vocabGateSubmit
              ? {
                  sentence: trimmed,
                  expectedCorrection,
                  ...(gateDefinition ? { definition: gateDefinition } : {}),
                  ...(gateCardId ? { cardId: gateCardId } : {}),
                  ...(gateWordKey ? { wordKey: gateWordKey } : {}),
                }
              : {
                  word: target.word,
                  sentence: trimmed,
                  definition: gateDefinition ?? target.definition,
                  expectedCorrection,
                },
          ),
        },
      );
      const data = (await res.json()) as {
        status?: string;
        headline?: string;
        tip?: string;
        corrected?: string;
        spelling?: string;
        grammar?: string;
        overallOk?: boolean;
        gatePassed?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setFeedback({
          status: "wrong",
          headline: data.error ?? t("flashcardGrammarError"),
          corrected: trimmed,
          spelling: "",
          grammar: "",
          tip: "",
          overallOk: false,
        });
        return;
      }
      let fb =
        normalizeSentenceFeedback(data) ?? {
          status: "wrong" as const,
          headline: t("flashcardGrammarError"),
          corrected: trimmed,
          spelling: "",
          grammar: "",
          tip: "",
          overallOk: false,
        };
      if (expectedCorrection) {
        fb = honorAppliedModelCorrection(trimmed, expectedCorrection, fb);
        if (fb.status === "good") {
          fb = { ...fb, headline: t("flashcardSuggestionApplied") };
        }
      }
      setFeedback(fb);
      if (sentenceCheckPassesPractice(fb.status)) {
        if (vocabGateSubmit && data.gatePassed) {
          onGatePassed?.();
        } else if (!vocabGateSubmit && card) {
          markCardProductionToday(card.id, "sentence");
        }
      }
    } catch {
      setFeedback({
        status: "wrong",
        headline: t("flashcardGrammarError"),
        corrected: trimmed,
        spelling: "",
        grammar: "",
        tip: "",
        overallOk: false,
      });
    } finally {
      setChecking(false);
      checkInFlight.current = false;
    }
  }

  function applySuggestion() {
    const suggested = feedback?.corrected?.trim();
    if (!suggested || !feedback) return;
    setText(suggested);
    void runCheck({ expectedCorrection: suggested, sentence: suggested });
  }

  function handleNext() {
    if (!feedback || !sentenceCheckPassesPractice(feedback.status)) return;
    onComplete?.({ countsAsCorrect: true });
  }

  return (
    <div className={embeddedInGate ? "space-y-3" : "space-y-4"}>
      {!vocabGateSubmit && !hideWordCue ? (
        <FlashcardSentenceWordCue
          word={target.word}
          definition={target.definition}
          example={target.example}
          card={card}
        />
      ) : null}

      <div className="relative">
        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (feedback) setFeedback(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && (!revealed || (revealed && !passed))) {
              e.preventDefault();
              void runCheck();
            }
          }}
          placeholder={t("flashcardYourSentencePlaceholder")}
          rows={3}
          maxLength={1200}
          spellCheck
          disabled={inputLocked}
          className={
            embeddedInGate
              ? `max-h-36 min-h-[4.25rem] w-full resize-y rounded-lg border-0 bg-white/80 py-2.5 pl-3 pr-12 text-sm leading-relaxed text-zinc-800 shadow-sm ring-1 ring-zinc-200/90 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-300/80 disabled:opacity-70 dark:bg-zinc-900/50 dark:text-zinc-100 dark:ring-zinc-600/80 dark:placeholder:text-zinc-500 dark:focus:ring-zinc-500`
              : `max-h-40 min-h-[4.5rem] w-full resize-y rounded-xl border border-zinc-200 bg-zinc-50/80 py-2.5 pl-3 pr-12 placeholder:text-sm placeholder:text-zinc-400 focus:border-zinc-300 focus:outline-none focus:ring-2 focus:ring-zinc-200/80 disabled:opacity-70 dark:border-zinc-700 dark:bg-zinc-800/50 dark:placeholder:text-zinc-500 dark:focus:border-zinc-600 dark:focus:ring-zinc-700 ${FLASHCARD_DRILL_BODY_CLASS}`
          }
        />
        <div className="absolute bottom-2 right-2">
          <FlashcardSentenceMicButton
            listening={speech.listening}
            transcribing={speech.transcribing}
            disabled={inputLocked || speech.transcribing}
            onToggle={handleMicToggle}
          />
        </div>
      </div>
      {speech.transcribing ? (
        <p className="text-xs text-violet-600 dark:text-violet-400">
          {t("flashcardSentenceMicTranscribing")}
        </p>
      ) : speech.listening ? (
        <p className="text-xs text-rose-600 dark:text-rose-400">
          {t("flashcardSentenceMicListening")}
        </p>
      ) : null}
      {text.trim().length > 0 && text.trim().length < 8 && (
        <p className="text-xs text-zinc-400">{t("flashcardSentenceTooShort")}</p>
      )}

      {!revealed ? (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void runCheck()}
            disabled={checking || !sentenceCountsAsProduction(text)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-zinc-800 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {checking ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4 text-violet-300 dark:text-violet-600" />
            )}
            {t("flashcardCheckShort")}
          </button>
          {onSkip ? (
            <button
              type="button"
              onClick={onSkip}
              disabled={checking}
              className="text-sm text-zinc-500 underline-offset-2 hover:underline disabled:opacity-40"
            >
              {t("flashcardSkipSentence")}
            </button>
          ) : null}
        </div>
      ) : (
        <>
          {feedback ? (
            <SentenceFeedbackPanel
              fb={feedback}
              userSentence={text.trim()}
              onApplySuggestion={
                feedback.corrected.trim() !== text.trim() && !passed
                  ? applySuggestion
                  : undefined
              }
            />
          ) : null}
          {passed ? (
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
            >
              {isStandaloneVocab ? t("close") : t("flashcardDrillNext")}
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void runCheck()}
                disabled={checking || !sentenceCountsAsProduction(text)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-zinc-800 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
              >
                {checking ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4 text-violet-300 dark:text-violet-600" />
                )}
                {t("flashcardCheckShort")}
              </button>
              {onSkip ? (
                <button
                  type="button"
                  onClick={onSkip}
                  disabled={checking}
                  className="text-sm text-zinc-500 underline-offset-2 hover:underline disabled:opacity-40"
                >
                  {t("flashcardSkipSentence")}
                </button>
              ) : null}
            </div>
          )}
        </>
      )}
    </div>
  );
}
