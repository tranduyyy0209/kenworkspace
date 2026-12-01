"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "react-toastify";
import { authFetch, getAuthToken, useAuth, useAuthModal } from "@/lib/auth-context";
import { useI18n } from "@/components/i18n-provider";
import { useSyncedRef } from "@/hooks/use-synced-ref";
import { FlashcardPracticeWriteStep } from "@/components/flashcards/FlashcardPracticeWriteStep";
import { FlashcardSentenceWordCue } from "@/components/flashcards/FlashcardSentenceWordCue";
import { useDailyTasks } from "@/components/daily-tasks/daily-tasks-context";
import {
  plainTextFromMaybeHtml,
  type VocabGateChallenge,
} from "@/lib/vocab-gate-challenge";
import { buildCuratedFlashcardPayload } from "@/lib/flashcard-curate-card";
import { updateFlashcard } from "@/lib/flashcard-storage";
import {
  VOCAB_AI_COUNTER_KEY,
  VOCAB_AI_DAILY_TARGET,
} from "@/lib/vocab-ai-daily";
import { clearVocabGatePopupSnooze } from "@/lib/vocab-gate-in-app-schedule";
import type { Flashcard } from "@/lib/flashcard-storage";
import { FLASHCARD_CHANGED_EVENT } from "@/lib/flashcard-storage";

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
  const { user, isLoading: authLoading } = useAuth();
  const { openAuthModal } = useAuthModal();
  const { counters, refresh: refreshDailyTasks } = useDailyTasks();
  const refreshDailyTasksRef = useSyncedRef(refreshDailyTasks);
  const passedRef = useRef(false);
  const openedAtRef = useRef(0);
  const reminderCount = counters[VOCAB_AI_COUNTER_KEY] ?? 0;
  const reminderTarget = VOCAB_AI_DAILY_TARGET;
  const [loading, setLoading] = useState(false);
  const [challenge, setChallenge] = useState<VocabGateChallenge | null>(null);
  const [editDefinition, setEditDefinition] = useState("");
  const [editExample, setEditExample] = useState("");
  const [missing, setMissing] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  /** Guards the background auto-fill below against writing stale results
   *  after the user has closed the modal or moved on to a different word. */
  const activeWordKeyRef = useRef<string | null>(null);

  /** The meaning/example are the whole point of this screen — a card
   *  missing either leaves the user guessing how to use the word. Fill
   *  gaps in the background (same engine as the old per-card "curate"
   *  action) and patch the screen in place once ready, without blocking
   *  the initial render. */
  const fillMissingFieldsInBackground = useCallback(
    (c: VocabGateChallenge) => {
      if (!c.flashcardId) return; // no card to enrich/persist (IELTS word list entry)
      const hasDefinition = !!plainTextFromMaybeHtml(c.definition || "").trim();
      const hasExample = !!plainTextFromMaybeHtml(c.example || "").trim();
      if (hasDefinition && hasExample) return;

      void (async () => {
        try {
          const draftCard = challengeToCard(c);
          const payload = await buildCuratedFlashcardPayload(draftCard);
          if (!payload) return;
          const updated = await updateFlashcard(
            c.flashcardId!,
            payload.word,
            payload.definition,
            payload.example,
            payload.ipa,
            payload.senseSnapshot,
            { skipDailyCounter: true },
          );
          if (!updated) return;
          // Still on the same word? Otherwise this result is stale — drop it.
          if (activeWordKeyRef.current !== c.wordKey) return;
          setChallenge((prev) =>
            prev && prev.wordKey === c.wordKey
              ? {
                  ...prev,
                  definition: updated.definition,
                  example: updated.example,
                  partOfSpeech: updated.partOfSpeech ?? prev.partOfSpeech,
                  ipa: updated.ipa ?? prev.ipa,
                }
              : prev,
          );
          setEditDefinition((prevVal) =>
            prevVal.trim() ? prevVal : plainTextFromMaybeHtml(updated.definition),
          );
          setEditExample((prevVal) =>
            prevVal.trim() ? prevVal : plainTextFromMaybeHtml(updated.example),
          );
        } catch {
          // best-effort enrichment — leave the card exactly as it was
        }
      })();
    },
    [],
  );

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
    const hasUrlHint = Boolean(urlCardId?.trim() || urlWordKey?.trim());

    try {
      if (!hasUrlHint) {
        const ensureRes = await authFetch("/api/push/vocab-gate/ensure?force=1");
        if (ensureRes.status === 401) {
          if (getAuthToken()) {
            await sleep(350);
            const retryEnsure = await authFetch(
              "/api/push/vocab-gate/ensure?force=1",
            );
            if (retryEnsure.status === 401) {
              setChallenge(null);
              setNeedsSignIn(true);
              openAuthModal({ blocking: true });
              return;
            }
          } else {
            setChallenge(null);
            setNeedsSignIn(true);
            openAuthModal({ blocking: true });
            return;
          }
        }
      }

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
          dailyComplete?: boolean;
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
        activeWordKeyRef.current = data.challenge.wordKey;
        fillMissingFieldsInBackground(data.challenge);
        return;
      }
    } catch {
      setChallenge(null);
      setMissing(true);
    } finally {
      setLoading(false);
    }
  }, [openAuthModal, urlCardId, urlWordKey, refreshDailyTasksRef, fillMissingFieldsInBackground]);

  const loadRef = useSyncedRef(load);

  useEffect(() => {
    if (!open) {
      passedRef.current = false;
      activeWordKeyRef.current = null;
      setChallenge(null);
      setEditDefinition("");
      setEditExample("");
      setMissing(false);
      setNeedsSignIn(false);
      return;
    }
    openedAtRef.current = Date.now();
    if (authLoading) return;
    if (!user) {
      setNeedsSignIn(true);
      openAuthModal({ blocking: true });
      return;
    }
    void loadRef.current();
  }, [open, authLoading, user?.id, openAuthModal, reloadKey, loadRef]);

  useEffect(() => {
    if (!open) return;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const onFlashcardChanged = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        void loadRef.current();
      }, 400);
    };
    window.addEventListener(FLASHCARD_CHANGED_EVENT, onFlashcardChanged);
    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      window.removeEventListener(FLASHCARD_CHANGED_EVENT, onFlashcardChanged);
    };
  }, [open, loadRef]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  function handleBackdropClose() {
    if (Date.now() - openedAtRef.current < 400) return;
    onClose();
  }

  function handleGatePassed() {
    if (passedRef.current) return;
    passedRef.current = true;
    clearVocabGatePopupSnooze();
    void refreshDailyTasks();
    toast.success(t("vocabPushGatePassed"));
    onClose();
    router.replace("/flashcards");
  }

  if (!open || typeof document === "undefined") return null;

  const card = challenge
    ? challengeToCard(challenge, {
        definition: editDefinition,
        example: editExample,
      })
    : null;

  const panelBody =
    authLoading || loading ? (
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
      <div className="rounded-xl border border-zinc-200 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800/30">
        <FlashcardSentenceWordCue
          embedded
          word={challenge!.word}
          partOfSpeech={challenge!.partOfSpeech}
          ipa={challenge!.ipa}
          definition={editDefinition}
          example={editExample}
        />
        <div className="border-t border-zinc-200/80 px-4 py-3 dark:border-zinc-700/80">
          <FlashcardPracticeWriteStep
            card={card}
            vocabGateSubmit
            embeddedInGate
            gateDefinition={editDefinition.trim() || undefined}
            gateCardId={challenge!.flashcardId}
            gateWordKey={challenge!.wordKey}
            onGatePassed={handleGatePassed}
          />
        </div>
      </div>
    );

  return createPortal(
    <div
      className="fixed inset-0 z-[110] flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vocab-push-gate-title"
      onClick={handleBackdropClose}
    >
      <div
        className="flex max-h-[min(92dvh,720px)] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900 sm:rounded-2xl"
        style={{
          paddingBottom: "max(0px, env(safe-area-inset-bottom, 0px))",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-zinc-200 px-4 py-4 dark:border-zinc-700 sm:px-5">
          <div className="min-w-0">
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
            className="shrink-0 rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            aria-label={t("cancel")}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-4 py-4 [-webkit-overflow-scrolling:touch] sm:px-5">
          {panelBody}
        </div>
      </div>
    </div>,
    document.body,
  );
}
