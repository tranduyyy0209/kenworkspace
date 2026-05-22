"use client";

import { useRef, useState } from "react";
import { ChevronRight, Loader2, Sparkles } from "lucide-react";
import { authFetch } from "@/lib/auth-context";
import { useI18n } from "@/components/i18n-provider";
import { SentenceFeedbackPanel } from "@/components/flashcards/SentenceFeedbackPanel";
import { cardLemma } from "@/lib/flashcard-quiz";
import { FLASHCARD_DRILL_BODY_CLASS } from "@/lib/flashcard-display";
import type { Flashcard } from "@/lib/flashcard-storage";
import { FlashcardDrillHeadword } from "@/components/flashcards/FlashcardDrillHeadword";
import {
  normalizeSentenceFeedback,
  sentenceCheckPassesPractice,
  type SentenceCheckResult,
} from "@/lib/flashcard-sentence-feedback";
import { markCardProductionToday } from "@/lib/flashcard-study-local";
import { sentenceCountsAsProduction } from "@/lib/flashcard-study-local";

type Props = {
  card: Flashcard;
  onComplete: (result: { countsAsCorrect: boolean }) => void;
  onSkip?: () => void;
};

export function FlashcardPracticeWriteStep({ card, onComplete, onSkip }: Props) {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const [checking, setChecking] = useState(false);
  const [feedback, setFeedback] = useState<SentenceCheckResult | null>(null);
  const checkInFlight = useRef(false);

  const revealed = feedback !== null;
  const passed = feedback?.status === "good";

  async function runCheck() {
    const trimmed = text.trim();
    if (!sentenceCountsAsProduction(trimmed)) return;
    if (checkInFlight.current) return;
    checkInFlight.current = true;
    setChecking(true);
    setFeedback(null);

    try {
      const res = await authFetch("/api/flashcards/check-sentence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          word: cardLemma(card),
          sentence: trimmed,
          definition: card.definition,
        }),
      });
      const data = (await res.json()) as {
        status?: string;
        headline?: string;
        tip?: string;
        corrected?: string;
        spelling?: string;
        grammar?: string;
        overallOk?: boolean;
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
      const fb = normalizeSentenceFeedback(data) ?? {
        status: "wrong" as const,
        headline: t("flashcardGrammarError"),
        corrected: trimmed,
        spelling: "",
        grammar: "",
        tip: "",
        overallOk: false,
      };
      setFeedback(fb);
      if (sentenceCheckPassesPractice(fb.status)) {
        markCardProductionToday(card.id, "sentence");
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
    if (!feedback?.corrected) return;
    setText(feedback.corrected);
    setFeedback(null);
  }

  function handleNext() {
    if (!feedback || !sentenceCheckPassesPractice(feedback.status)) return;
    onComplete({ countsAsCorrect: true });
  }

  return (
    <div className="space-y-4">
      <FlashcardDrillHeadword card={card} />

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
        disabled={checking || (revealed && passed)}
        className={`max-h-40 min-h-[4.5rem] w-full resize-y rounded-xl border border-zinc-200 bg-zinc-50/80 px-3 py-2.5 placeholder:text-sm placeholder:text-zinc-400 focus:border-zinc-300 focus:outline-none focus:ring-2 focus:ring-zinc-200/80 disabled:opacity-70 dark:border-zinc-700 dark:bg-zinc-800/50 dark:placeholder:text-zinc-500 dark:focus:border-zinc-600 dark:focus:ring-zinc-700 ${FLASHCARD_DRILL_BODY_CLASS}`}
      />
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
              {t("flashcardDrillNext")}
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
