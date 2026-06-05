"use client";

import { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "react-toastify";
import { authFetch, getAuthToken, useAuth } from "@/lib/auth-context";
import { useI18n } from "@/components/i18n-provider";
import { FlashcardPracticeWriteStep } from "@/components/flashcards/FlashcardPracticeWriteStep";
import {
  flashcardHeading,
  flashcardWordWithoutGloss,
} from "@/lib/flashcard-display";
import { useDailyTasks } from "@/components/daily-tasks/daily-tasks-context";
import {
  plainTextFromMaybeHtml,
  type VocabGateChallenge,
} from "@/lib/vocab-gate-challenge";
import {
  VOCAB_REMINDER_COUNTER_KEY,
  VOCAB_REMINDER_DAILY_TARGET,
} from "@/lib/vocab-reminder-daily";
import { clearVocabGatePopupSnooze } from "@/lib/vocab-gate-in-app-schedule";
import type { Flashcard } from "@/lib/flashcard-storage";

function challengeToCard(
  c: VocabGateChallenge,
  overrides?: { definition?: string; example?: string },
): Flashcard {
  return {
    id: c.flashcardId ?? `gate-${c.wordKey}`,
    setId: "",
    word: c.word,
    definition: overrides?.definition ?? c.definition,
    example: overrides?.example ?? c.example,
    createdAt: new Date().toISOString(),
    partOfSpeech: c.partOfSpeech ?? undefined,
    ipa: c.ipa ?? undefined,
  };
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function GateWordPreview({
  challenge,
  definition,
  example,
  onDefinitionChange,
  onExampleChange,
}: {
  challenge: VocabGateChallenge;
  definition: string;
  example: string;
  onDefinitionChange: (value: string) => void;
  onExampleChange: (value: string) => void;
}) {
  const { t } = useI18n();
  const raw = flashcardWordWithoutGloss(challenge.word);
  const { lemma, posLabel } = flashcardHeading(raw, challenge.partOfSpeech ?? undefined);
  const displayLemma = lemma.trim() || raw.trim() || challenge.word.trim();
  const ipa = challenge.ipa?.trim();
  const fieldClass =
    "mt-1 w-full resize-y rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm leading-relaxed text-zinc-800 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-200/80 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:ring-zinc-600";
  const labelClass =
    "text-[11px] font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400";

  return (
    <div className="mb-4 rounded-xl border border-zinc-200 bg-zinc-50/80 px-4 py-3 dark:border-zinc-700 dark:bg-zinc-800/40">
      <p className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
        {displayLemma}
        {posLabel ? (
          <span className="ml-2 text-sm font-normal text-zinc-500 dark:text-zinc-400">
            ({posLabel})
          </span>
        ) : null}
        {ipa ? (
          <span className="ml-2 text-sm font-normal tabular-nums text-zinc-500 dark:text-zinc-400">
            /{ipa.replace(/^\/+|\/+$/g, "")}/
          </span>
        ) : null}
      </p>
      <div className="mt-3 space-y-3">
        <div>
          <label className={labelClass} htmlFor="vocab-gate-definition">
            {t("meaning")}
          </label>
          <textarea
            id="vocab-gate-definition"
            rows={2}
            value={definition}
            onChange={(e) => onDefinitionChange(e.target.value)}
            placeholder={t("meaning")}
            className={fieldClass}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="vocab-gate-example">
            {t("example")}
          </label>
          <textarea
            id="vocab-gate-example"
            rows={2}
            value={example}
            onChange={(e) => onExampleChange(e.target.value)}
            placeholder={t("example")}
            className={`${fieldClass} italic`}
          />
        </div>
      </div>
    </div>
  );
}

export function VocabPushGateModal({
  open,
  onClose,
  urlCardId,
  urlWordKey,
  reloadKey = 0,
}: {
  open: boolean;
  onClose: () => void;
  urlCardId?: string | null;
  urlWordKey?: string | null;
  reloadKey?: number;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const { user, isLoading: authLoading, openAuthModal } = useAuth();
  const { counters, refresh: refreshDailyTasks } = useDailyTasks();
  const reminderCount = counters[VOCAB_REMINDER_COUNTER_KEY] ?? 0;
  const reminderTarget = VOCAB_REMINDER_DAILY_TARGET;
  const [loading, setLoading] = useState(false);
  const [challenge, setChallenge] = useState<VocabGateChallenge | null>(null);
  const [editDefinition, setEditDefinition] = useState("");
  const [editExample, setEditExample] = useState("");
  const [missing, setMissing] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setMissing(false);
    setNeedsSignIn(false);

    const qs = new URLSearchParams();
    if (urlCardId?.trim()) qs.set("cardId", urlCardId.trim());
    if (urlWordKey?.trim()) qs.set("wordKey", urlWordKey.trim());
    const path = qs.toString()
      ? `/api/push/vocab-gate?${qs.toString()}`
      : "/api/push/vocab-gate";

    try {
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const res = await authFetch(path);
        if (res.status === 401) {
          if (attempt < 3 && getAuthToken()) {
            await sleep(350 * (attempt + 1));
            continue;
          }
          setChallenge(null);
          setNeedsSignIn(true);
          openAuthModal({ blocking: true });
          return;
        }

        const data = (await res.json()) as {
          pending?: boolean;
          challenge?: VocabGateChallenge;
          error?: string;
        };

        if (!res.ok) {
          setChallenge(null);
          setMissing(true);
          return;
        }

        if (!data.pending || !data.challenge?.word?.trim()) {
          setChallenge(null);
          setMissing(true);
          return;
        }

        setChallenge(data.challenge);
        setEditDefinition(
          plainTextFromMaybeHtml(data.challenge.definition ?? ""),
        );
        setEditExample(plainTextFromMaybeHtml(data.challenge.example ?? ""));
        return;
      }
    } catch {
      setChallenge(null);
      setMissing(true);
    } finally {
      setLoading(false);
    }
  }, [openAuthModal, urlCardId, urlWordKey]);

  useEffect(() => {
    if (!open) {
      setChallenge(null);
      setEditDefinition("");
      setEditExample("");
      setMissing(false);
      setNeedsSignIn(false);
      return;
    }
    if (authLoading) return;
    if (!user) {
      setNeedsSignIn(true);
      openAuthModal({ blocking: true });
      return;
    }
    void load();
  }, [open, authLoading, user, user?.id, load, openAuthModal, reloadKey]);

  function handleGatePassed() {
    clearVocabGatePopupSnooze();
    void refreshDailyTasks();
    toast.success(t("vocabPushGatePassed"));
    onClose();
    router.replace("/flashcards");
  }

  if (!open) return null;

  const card = challenge
    ? challengeToCard(challenge, {
        definition: editDefinition,
        example: editExample,
      })
    : null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/45 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vocab-push-gate-title"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2
              id="vocab-push-gate-title"
              className="text-lg font-semibold text-zinc-900 dark:text-zinc-100"
            >
              {t("vocabPushGateTitle")}
              <span className="ml-2 text-sm font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                ({reminderCount}/{reminderTarget})
              </span>
            </h2>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              {reminderCount >= reminderTarget
                ? t("vocabPushGateDailyDone")
                : t("vocabPushGateSubtitle").replace(
                    "{remaining}",
                    String(Math.max(0, reminderTarget - reminderCount)),
                  )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            aria-label={t("cancel")}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {authLoading || loading ? (
          <p className="text-sm text-zinc-500">{t("vocabPushGateLoading")}</p>
        ) : needsSignIn ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-300">
            {t("vocabPushGateSignIn")}
          </p>
        ) : missing || !card ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-300">
            {t("vocabPushGateNone")}
          </p>
        ) : (
          <>
            <GateWordPreview
              challenge={challenge!}
              definition={editDefinition}
              example={editExample}
              onDefinitionChange={setEditDefinition}
              onExampleChange={setEditExample}
            />
            <FlashcardPracticeWriteStep
              card={card}
              vocabGateSubmit
              gateDefinition={editDefinition.trim() || undefined}
              onGatePassed={handleGatePassed}
              onComplete={({ countsAsCorrect }) => {
                if (countsAsCorrect) handleGatePassed();
              }}
            />
          </>
        )}
      </div>
    </div>
  );
}
