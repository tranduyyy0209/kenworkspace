"use client";

import { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "react-toastify";
import { authFetch } from "@/lib/auth-context";
import { useI18n } from "@/components/i18n-provider";
import { FlashcardPracticeWriteStep } from "@/components/flashcards/FlashcardPracticeWriteStep";
import type { Flashcard } from "@/lib/flashcard-storage";

type GateChallenge = {
  wordKey: string;
  flashcardId: string | null;
  word: string;
  definition: string;
  example: string;
  partOfSpeech: string | null;
  ipa: string | null;
  source: string;
};

function challengeToCard(c: GateChallenge): Flashcard {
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

export function VocabPushGateModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [challenge, setChallenge] = useState<GateChallenge | null>(null);
  const [missing, setMissing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setMissing(false);
    try {
      const res = await authFetch("/api/push/vocab-gate");
      const data = (await res.json()) as {
        pending?: boolean;
        challenge?: GateChallenge;
        error?: string;
      };
      if (!res.ok) {
        setChallenge(null);
        setMissing(true);
        return;
      }
      if (!data.pending || !data.challenge) {
        setChallenge(null);
        setMissing(true);
        return;
      }
      setChallenge(data.challenge);
    } catch {
      setChallenge(null);
      setMissing(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void load();
  }, [open, load]);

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

        {loading ? (
          <p className="text-sm text-zinc-500">{t("vocabPushGateLoading")}</p>
        ) : missing || !card ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-300">
            {t("vocabPushGateNone")}
          </p>
        ) : (
          <FlashcardPracticeWriteStep
            card={card}
            vocabGateSubmit
            onGatePassed={handleGatePassed}
            onComplete={({ countsAsCorrect }) => {
              if (countsAsCorrect) handleGatePassed();
            }}
          />
        )}
      </div>
    </div>
  );
}
