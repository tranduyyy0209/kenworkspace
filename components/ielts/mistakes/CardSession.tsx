"use client";

import { useEffect, useState } from "react";
import { Loader2, Volume2 } from "lucide-react";
import { toast } from "react-toastify";
import { CARD_DAILY_LIMIT } from "@/lib/ielts-mistakes/schedule";
import type { IeltsParaphraseCard } from "@/lib/ielts-mistakes/types";
import { speakEnglish } from "@/components/ielts/mistakes/speak";
import { ModalShell, btnPrimary, btnSecondary } from "@/components/ielts/mistakes/mistake-ui";
import { useMistakesT } from "@/components/ielts/mistakes/mistakes-i18n";

type Props = {
  cards: IeltsParaphraseCard[];
  onReview: (id: string, review: "remember" | "forget") => Promise<unknown>;
  onClose: () => void;
};

/** Mostly-Latin text is English; anything with Vietnamese letters is not read aloud. */
function looksEnglish(s: string): boolean {
  return /[a-z]/i.test(s) && !/[ăâđêôơưàáảãạèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵ]/i.test(s);
}

export function CardSession({ cards, onReview, onClose }: Props) {
  const { t, errorText } = useMistakesT();
  const [queue] = useState(() => cards.slice(0, CARD_DAILY_LIMIT));
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tally, setTally] = useState({ remember: 0, forget: 0 });
  const card = queue[index] ?? null;

  const answer = async (review: "remember" | "forget") => {
    if (!card || saving) return;
    setSaving(true);
    try {
      await onReview(card.id, review);
      setTally((t) => ({ ...t, [review]: t[review] + 1 }));
      setFlipped(false);
      setIndex((i) => i + 1);
    } catch (e) {
      toast.error(errorText(e, "saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  // Keyboard: Space flips, 1 = forgot, 2 = remembered.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
      if (e.key === " ") {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (flipped && e.key === "1") {
        void answer("forget");
      } else if (flipped && e.key === "2") {
        void answer("remember");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!card) {
    return (
      <ModalShell title={t("cardSessionTitle")} onClose={onClose}>
        <div className="py-6 text-center">
          <p className="text-lg font-bold text-zinc-900 dark:text-zinc-50">{t("doneToday")}</p>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">
            {t("cardTally", { remember: tally.remember, forget: tally.forget })}
          </p>
          <p className="mx-auto mt-3 max-w-sm text-xs text-zinc-500 dark:text-zinc-400">{t("cardDoneHint")}</p>
          <button type="button" className={`${btnPrimary} mt-5`} onClick={onClose}>
            {t("close")}
          </button>
        </div>
      </ModalShell>
    );
  }

  const speakable = (s: string) =>
    looksEnglish(s) ? (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          void speakEnglish(s);
        }}
        className="ml-2 inline-flex cursor-pointer rounded-full p-1 align-middle text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
        aria-label={t("listen")}
      >
        <Volume2 className="h-4 w-4" aria-hidden />
      </button>
    ) : null;

  return (
    <ModalShell
      title={`${t("cardSessionTitle")} · ${index + 1}/${queue.length}`}
      onClose={onClose}
      footer={
        flipped ? (
          <>
            <button type="button" className={btnSecondary} onClick={() => void answer("forget")} disabled={saving}>
              {t("forgot")} <span className="text-xs text-zinc-400">(1)</span>
            </button>
            <button type="button" className={btnPrimary} onClick={() => void answer("remember")} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
              {t("remembered")} <span className="text-xs opacity-70">(2)</span>
            </button>
          </>
        ) : (
          <button type="button" className={btnPrimary} onClick={() => setFlipped(true)}>
            {t("showBack")} <span className="text-xs opacity-70">(Space)</span>
          </button>
        )
      }
    >
      <div
        className="flex min-h-[14rem] cursor-pointer flex-col items-center justify-center gap-4 rounded-2xl border border-sky-100 bg-gradient-to-br from-sky-50 to-white px-5 py-8 text-center dark:border-sky-500/20 dark:from-sky-500/10 dark:to-zinc-900"
        onClick={() => setFlipped((f) => !f)}
      >
        <p className="text-xs font-semibold uppercase tracking-wide text-sky-700/70 dark:text-sky-300/70">
          {t("cardPrompt")}
        </p>
        <p className="text-xl font-bold leading-snug text-zinc-900 dark:text-zinc-50">
          {card.front}
          {speakable(card.front)}
        </p>
        {flipped ? (
          <>
            <div className="h-px w-16 bg-sky-200 dark:bg-sky-500/30" />
            <p className="text-lg font-semibold leading-snug text-sky-800 dark:text-sky-200">
              {card.back || "—"}
              {card.back ? speakable(card.back) : null}
            </p>
          </>
        ) : (
          <p className="text-xs text-zinc-400">{t("cardThinkFirst")}</p>
        )}
        {card.context ? <p className="text-[11px] text-zinc-400">{card.context}</p> : null}
      </div>
    </ModalShell>
  );
}
