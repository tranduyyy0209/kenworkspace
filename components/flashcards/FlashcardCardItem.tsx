"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  ArrowRightLeft,
  Check,
  Loader2,
  Pencil,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { authFetch } from "@/lib/auth-context";
import { cardLemma } from "@/lib/flashcard-quiz";
import { useI18n } from "@/components/i18n-provider";
import type { Flashcard } from "@/lib/flashcard-storage";
import { WordPronounceButton } from "@/components/word-pronounce-button";
import { flashcardHeadingLine } from "@/lib/flashcard-display";
import { plainTextForSpeech } from "@/lib/english-speech";
import { sanitizeFlashcardDefinitionHtml } from "@/lib/sanitize-html-app";
import {
  normalizeSentenceFeedback,
  sentenceCheckCountsAsDone,
  type SentenceCheckResult,
} from "@/lib/flashcard-sentence-feedback";
import {
  getSentenceFeedback,
  getUserSentence,
  isCardUsedToday,
  markCardProductionToday,
  sentenceCountsAsProduction,
  setSentenceFeedback,
  setUserSentence,
} from "@/lib/flashcard-study-local";

const RichTextEditor = dynamic(
  () => import("@/components/RichTextEditor").then((m) => m.RichTextEditor),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-[60px] animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-800" />
    ),
  },
);

export type FlashcardCardItemProps = {
  card: Flashcard;
  isEditing: boolean;
  editingCard: {
    id: string;
    word: string;
    definition: string;
    example: string;
    ipa: string;
  } | null;
  savingCard: boolean;
  movingCardId: string | null;
  moveTargetSetId: string;
  movingCardBusy: boolean;
  otherSets: { id: string; name: string }[];
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSaveEdit: () => void;
  onEditChange: (
    patch: Partial<{
      word: string;
      definition: string;
      example: string;
      ipa: string;
    }>,
  ) => void;
  onDelete: () => void;
  onToggleMove: () => void;
  onMoveTargetChange: (setId: string) => void;
  onConfirmMove: () => void;
  onCancelMove: () => void;
};

export function FlashcardCardItem({
  card,
  isEditing,
  editingCard,
  savingCard,
  movingCardId,
  moveTargetSetId,
  movingCardBusy,
  otherSets,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onEditChange,
  onDelete,
  onToggleMove,
  onMoveTargetChange,
  onConfirmMove,
  onCancelMove,
}: FlashcardCardItemProps) {
  const { t } = useI18n();
  const [meaningOpen, setMeaningOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [userSentence, setUserSentenceState] = useState("");
  const [checkingGrammar, setCheckingGrammar] = useState(false);
  const [grammarFb, setGrammarFb] = useState<SentenceCheckResult | null>(null);
  const [usedToday, setUsedToday] = useState(false);
  const lastCheckedSentence = useRef("");
  const checkInFlight = useRef(false);

  const refreshLocal = useCallback(() => {
    const sentence = getUserSentence(card.id);
    setUserSentenceState(sentence);
    const saved = getSentenceFeedback(card.id);
    setGrammarFb(normalizeSentenceFeedback(saved));
    setUsedToday(isCardUsedToday(card.id));
    if (sentence.trim() || saved) {
      setExpanded(true);
    }
  }, [card.id]);

  useEffect(() => {
    refreshLocal();
    const onDaily = () => refreshLocal();
    window.addEventListener("flashcard-daily-updated", onDaily);
    return () => window.removeEventListener("flashcard-daily-updated", onDaily);
  }, [refreshLocal]);

  const heading = flashcardHeadingLine(card.word, card.partOfSpeech, card.ipa);
  const completed =
    usedToday ||
    (grammarFb != null && sentenceCheckCountsAsDone(grammarFb.status));
  const meaningToggleClass =
    "inline-flex rounded-md border border-dashed border-zinc-300 px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:border-zinc-400 hover:bg-zinc-50 hover:text-zinc-900 dark:border-zinc-500 dark:text-zinc-300 dark:hover:border-zinc-400 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-100";

  function openExpanded() {
    setExpanded(true);
  }

  function handleShowMeaning() {
    setMeaningOpen(true);
    setExpanded(true);
  }

  function handleHideMeaning() {
    setMeaningOpen(false);
    const hasPractice =
      userSentence.trim().length > 0 ||
      grammarFb != null ||
      movingCardId === card.id;
    if (!hasPractice) setExpanded(false);
  }

  async function runGrammarCheck(text: string, explicitSubmit = false) {
    const trimmed = text.trim();
    if (!sentenceCountsAsProduction(trimmed)) return;
    if (checkInFlight.current) return;
    if (!explicitSubmit && trimmed === lastCheckedSentence.current && grammarFb) return;

    checkInFlight.current = true;
    setCheckingGrammar(true);
    if (explicitSubmit) setGrammarFb(null);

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
        overallOk?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setGrammarFb({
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
      setGrammarFb(fb);
      setSentenceFeedback(card.id, {
        status: fb.status,
        headline: fb.headline,
        spelling: fb.spelling,
        grammar: fb.grammar,
        tip: fb.tip,
        corrected: fb.corrected,
        overallOk: fb.overallOk,
      });
      lastCheckedSentence.current = trimmed;
      if (sentenceCheckCountsAsDone(fb.status)) {
        markCardProductionToday(card.id, "sentence");
      }
      if (explicitSubmit) {
        void import("@/components/daily-tasks/daily-tasks-auto-detect").then(
          ({ tryIncrementVocabSentenceCounter }) =>
            tryIncrementVocabSentenceCounter(trimmed, fb.status),
        );
      }
      refreshLocal();
    } catch {
      setGrammarFb({
        status: "wrong",
        headline: t("flashcardGrammarError"),
        corrected: trimmed,
        spelling: "",
        grammar: "",
        tip: "",
        overallOk: false,
      });
    } finally {
      setCheckingGrammar(false);
      checkInFlight.current = false;
    }
  }

  function handleSentenceBlur() {
    setUserSentence(card.id, userSentence);
  }

  function submitSentenceCheck() {
    void runGrammarCheck(userSentence, true);
  }

  function applySuggestion() {
    if (!grammarFb?.corrected) return;
    const next = grammarFb.corrected;
    setUserSentenceState(next);
    setUserSentence(card.id, next);
    lastCheckedSentence.current = "";
    setGrammarFb(null);
  }

  if (isEditing && editingCard) {
    return (
      <li className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900">
        <div className="space-y-3">
          <input
            type="text"
            value={editingCard.word}
            onChange={(e) => onEditChange({ word: e.target.value })}
            placeholder={t("wordLabel")}
            className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-sm font-semibold text-zinc-900 focus:border-zinc-500 focus:outline-none dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
          />
          <input
            type="text"
            value={editingCard.ipa}
            onChange={(e) => onEditChange({ ipa: e.target.value })}
            placeholder={t("flashcardIpaPlaceholder")}
            aria-label={t("flashcardIpaLabel")}
            className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 font-mono text-sm text-zinc-700 focus:border-zinc-500 focus:outline-none dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
          />
          <input
            type="text"
            value={editingCard.definition}
            onChange={(e) => onEditChange({ definition: e.target.value })}
            placeholder={t("definitionLabel")}
            className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-sm text-zinc-700 focus:border-zinc-500 focus:outline-none dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
          />
          <RichTextEditor
            value={editingCard.example}
            onChange={(html) => onEditChange({ example: html })}
            placeholder="Example…"
            minHeightClassName="min-h-[80px]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onCancelEdit}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <X className="h-3.5 w-3.5" />
              {t("cancelButton")}
            </button>
            <button
              type="button"
              onClick={onSaveEdit}
              disabled={savingCard || !editingCard.word.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              <Check className="h-3.5 w-3.5" />
              {savingCard ? t("saving") : t("saveButton")}
            </button>
          </div>
        </div>
      </li>
    );
  }

  return (
    <li
      className={`group rounded-xl border bg-white transition-all dark:bg-zinc-900 ${
        completed
          ? "border-emerald-300/90 bg-emerald-50/25 shadow-sm shadow-emerald-100/80 ring-1 ring-emerald-200/60 dark:border-emerald-700/50 dark:bg-emerald-950/15 dark:shadow-emerald-950/40 dark:ring-emerald-900/40"
          : "border-zinc-200 dark:border-zinc-700"
      } ${expanded ? "p-4" : "p-3"} hover:shadow-md`}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {completed && (
              <Check
                className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                aria-hidden
              />
            )}
            <p
              className={`min-w-0 flex-1 text-base font-semibold tracking-tight ${
                completed
                  ? "text-emerald-950 dark:text-emerald-100"
                  : "text-zinc-900 dark:text-zinc-100"
              }`}
            >
              {heading}
            </p>
            <WordPronounceButton
              text={cardLemma(card) || card.word}
              label={t("pronounceWord")}
            />
            {completed && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100/90 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                {t("flashcardUsedToday")}
              </span>
            )}
          </div>

          {!expanded ? (
            <button
              type="button"
              onClick={handleShowMeaning}
              className={`mt-2 ${meaningToggleClass}`}
            >
              {t("flashcardShowMeaning")}
            </button>
          ) : (
            <div className="mt-3 space-y-3">
              {meaningOpen ? (
                <div className="space-y-2">
                  {card.definition ? (
                    <div className="flex items-start gap-2">
                      <div
                        className="prose prose-sm min-w-0 flex-1 max-w-none text-zinc-600 dark:prose-invert dark:text-zinc-400"
                        dangerouslySetInnerHTML={{
                          __html: sanitizeFlashcardDefinitionHtml(card.definition),
                        }}
                      />
                      <WordPronounceButton
                        text={card.definition}
                        label={t("pronounceMeaning")}
                      />
                    </div>
                  ) : (
                    <p className="text-sm text-zinc-400">—</p>
                  )}
                  {card.example && (
                    <div
                      className="prose prose-sm max-w-none italic text-zinc-500 prose-zinc dark:prose-invert dark:text-zinc-400"
                      dangerouslySetInnerHTML={{
                        __html: sanitizeFlashcardDefinitionHtml(card.example),
                      }}
                    />
                  )}
                  <button
                    type="button"
                    onClick={handleHideMeaning}
                    className={meaningToggleClass}
                  >
                    {t("flashcardHideMeaning")}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleShowMeaning}
                  className={meaningToggleClass}
                >
                  {t("flashcardShowMeaning")}
                </button>
              )}

              <div className="border-t border-zinc-100 pt-2.5 dark:border-zinc-800">
                <textarea
                  value={userSentence}
                  onChange={(e) => setUserSentenceState(e.target.value)}
                  onFocus={openExpanded}
                  onBlur={handleSentenceBlur}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      submitSentenceCheck();
                    }
                  }}
                  placeholder={t("flashcardYourSentencePlaceholder")}
                  rows={4}
                  maxLength={1200}
                  spellCheck
                  className="max-h-48 min-h-[5.5rem] w-full resize-y rounded-md border border-zinc-100 bg-zinc-50/80 px-2.5 py-2 text-sm leading-relaxed text-zinc-800 placeholder:text-xs placeholder:text-zinc-400 focus:border-zinc-200 focus:outline-none focus:ring-1 focus:ring-zinc-200 dark:border-zinc-700/80 dark:bg-zinc-800/50 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-zinc-600 dark:focus:ring-zinc-700"
                />
                <p className="mt-1 text-[10px] text-zinc-400 dark:text-zinc-500">
                  {t("flashcardSentenceEnterHint")}
                </p>
                {userSentence.trim().length > 0 &&
                  userSentence.trim().length < 8 && (
                    <p className="mt-1 text-[10px] text-zinc-400">
                      {t("flashcardSentenceTooShort")}
                    </p>
                  )}
                <div className="mt-1.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={submitSentenceCheck}
                    disabled={
                      checkingGrammar ||
                      !sentenceCountsAsProduction(userSentence)
                    }
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 disabled:opacity-40 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                  >
                    {checkingGrammar ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Sparkles className="h-3 w-3 text-violet-500 dark:text-violet-400" />
                    )}
                    {t("flashcardCheckShort")}
                  </button>
                </div>
                {grammarFb && (
                  <SentenceFeedbackPanel
                    fb={grammarFb}
                    userSentence={userSentence.trim()}
                    onApplySuggestion={applySuggestion}
                  />
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
          <button
            type="button"
            onClick={onToggleMove}
            className={`rounded-md p-1.5 ${
              movingCardId === card.id
                ? "bg-zinc-200 text-zinc-700 opacity-100 dark:bg-zinc-700 dark:text-zinc-100"
                : "text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-300"
            }`}
            title={t("flashcardMoveTitle")}
          >
            <ArrowRightLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onStartEdit}
            className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-300"
            title={t("editCardTitle")}
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="rounded-md p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/20 dark:hover:text-red-400"
            title={t("deleteCardTitle")}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {movingCardId === card.id && (
        <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
          <label className="flex min-w-[min(100%,14rem)] flex-1 flex-col gap-1">
            <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              {t("flashcardMoveTitle")}
            </span>
            <select
              value={moveTargetSetId}
              onChange={(e) => onMoveTargetChange(e.target.value)}
              disabled={movingCardBusy}
              className="rounded-lg border border-zinc-300 bg-white px-2.5 py-2 text-sm text-zinc-900 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
            >
              {otherSets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={onConfirmMove}
              disabled={movingCardBusy || !moveTargetSetId}
              className="rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              {t("flashcardMoveButton")}
            </button>
            <button
              type="button"
              onClick={onCancelMove}
              disabled={movingCardBusy}
              className="rounded-lg border border-zinc-300 px-3 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              {t("flashcardMoveCancel")}
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

function SentenceFeedbackPanel({
  fb,
  userSentence,
  onApplySuggestion,
}: {
  fb: SentenceCheckResult;
  userSentence: string;
  onApplySuggestion: () => void;
}) {
  const { t } = useI18n();
  const styles =
    fb.status === "good"
      ? "border-emerald-200/70 bg-emerald-50/70 text-emerald-950 dark:border-emerald-800/50 dark:bg-emerald-950/25 dark:text-emerald-100"
      : fb.status === "minor"
        ? "border-amber-200/70 bg-amber-50/60 text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/20 dark:text-amber-100"
        : "border-red-200/70 bg-red-50/50 text-red-950 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-100";

  const label =
    fb.status === "good"
      ? t("flashcardFeedbackGood")
      : fb.status === "minor"
        ? t("flashcardFeedbackMinor")
        : t("flashcardFeedbackWrong");

  const showSuggestion =
    fb.corrected.trim().length > 0 &&
    fb.corrected.trim() !== userSentence &&
    fb.status !== "good";

  return (
    <div className={`mt-2 rounded-md border px-2 py-1.5 ${styles}`}>
      <div className="flex items-center gap-1.5">
        {fb.status === "good" && (
          <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />
        )}
        <span className="text-[10px] font-bold uppercase tracking-wider opacity-80">
          {label}
        </span>
      </div>
      <p className="mt-0.5 text-[11px] leading-snug">{fb.headline}</p>
      {fb.spelling.trim() ? (
        <p className="mt-1 text-[11px] leading-snug text-current/90">
          <span className="font-semibold">{t("flashcardSpellingNotes")}: </span>
          {fb.spelling}
        </p>
      ) : null}
      {fb.grammar.trim() ? (
        <p className="mt-1 text-[11px] leading-snug text-current/90">
          <span className="font-semibold">{t("flashcardGrammarNotes")}: </span>
          {fb.grammar}
        </p>
      ) : null}
      {fb.tip.trim() ? (
        <p className="mt-1 text-[11px] leading-snug text-current/85">
          <span className="font-semibold">{t("flashcardSentenceTip")}: </span>
          {fb.tip}
        </p>
      ) : null}
      {showSuggestion && (
        <button
          type="button"
          onClick={onApplySuggestion}
          className="mt-1.5 w-full rounded border border-current/15 bg-white/50 px-2 py-1 text-left text-[11px] leading-snug transition hover:bg-white/80 dark:bg-black/20 dark:hover:bg-black/30"
        >
          <span className="font-medium">{t("flashcardBetterSentence")}</span>
          <span className="mt-0.5 block whitespace-pre-wrap text-current/90 leading-relaxed">
            {fb.corrected}
          </span>
        </button>
      )}
    </div>
  );
}
