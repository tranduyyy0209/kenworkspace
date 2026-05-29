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
import {
  plainTextFromMaybeHtml,
  type VocabGateChallenge,
} from "@/lib/vocab-gate-challenge";
import type { Flashcard } from "@/lib/flashcard-storage";

function challengeToCard(c: VocabGateChallenge): Flashcard {
  return {
    id: c.flashcardId ?? `gate-${c.wordKey}`,
    setId: "",
    word: c.word,
    definition: c.definition,
    example: c.example,
    createdAt: new Date().toISOString(),
    partOfSpeech: c.partOfSpeech ?? undefined,
    ipa: c.ipa ?? undefined,
  };
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function GateWordPreview({ challenge }: { challenge: VocabGateChallenge }) {
  const raw = flashcardWordWithoutGloss(challenge.word);
  const { lemma, posLabel } = flashcardHeading(raw, challenge.partOfSpeech ?? undefined);
  const displayLemma = lemma.trim() || raw.trim() || challenge.word.trim();
  const definition = plainTextFromMaybeHtml(challenge.definition);
  const example = challenge.example.trim();
  const ipa = challenge.ipa?.trim();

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
      {definition ? (
        <p className="mt-2 text-[15px] leading-relaxed text-zinc-700 dark:text-zinc-300">
          {definition}
        </p>
      ) : null}
      {example ? (
        <p className="mt-1.5 text-sm italic text-zinc-500 dark:text-zinc-400">
          {example}
        </p>
      ) : null}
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
  const [loading, setLoading] = useState(false);
  const [challenge, setChallenge] = useState<VocabGateChallenge | null>(null);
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

  useEffect(() => {
    if (!challenge?.wordKey) return;
    void import("@/components/daily-tasks/daily-tasks-auto-detect").then(
      ({ tryIncrementVocabReminderCounter }) => {
        tryIncrementVocabReminderCounter(challenge.wordKey);
      },
    );
  }, [challenge?.wordKey]);

  function handleGatePassed() {
    toast.success(t("vocabPushGatePassed"));
    onClose();
    router.replace("/flashcards");
  }

  if (!open) return null;

  const card = challenge ? challengeToCard(challenge) : null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/45 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vocab-push-gate-title"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2
              id="vocab-push-gate-title"
              className="text-lg font-semibold text-zinc-900 dark:text-zinc-100"
            >
              {t("vocabPushGateTitle")}
            </h2>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              {t("vocabPushGateSubtitle")}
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
            <GateWordPreview challenge={challenge!} />
            <FlashcardPracticeWriteStep
              card={card}
              vocabGateSubmit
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
