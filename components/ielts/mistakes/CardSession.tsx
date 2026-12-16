"use client";

import { useEffect, useState } from "react";
import { Loader2, Pencil, Trash2, Volume2 } from "lucide-react";
import { toast } from "react-toastify";
import { authFetch } from "@/lib/auth-context";
import { CARD_DAILY_LIMIT } from "@/lib/ielts-mistakes/schedule";
import type { IeltsParaphraseCard } from "@/lib/ielts-mistakes/types";
import type { CardQuestionContext } from "@/lib/ielts-mistakes/question-types";
import { speakEnglish } from "@/components/ielts/mistakes/speak";
import {
  AutoTextarea,
  ModalShell,
  btnGhost,
  btnPrimary,
  btnSecondary,
  labelClass,
} from "@/components/ielts/mistakes/mistake-ui";
import { useMistakesT } from "@/components/ielts/mistakes/mistakes-i18n";

type Props = {
  cards: IeltsParaphraseCard[];
  onReview: (id: string, review: "remember" | "forget") => Promise<unknown>;
  onEdit: (
    id: string,
    patch: { front: string; back: string; meaning: string },
  ) => Promise<IeltsParaphraseCard>;
  onDelete: (id: string) => Promise<unknown>;
  onClose: () => void;
};

const VIETNAMESE = /[ăâđêôơưàáảãạèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵ]/i;

/** Mostly-Latin text is English; anything with Vietnamese letters is not read aloud. */
function looksEnglish(s: string): boolean {
  return /[a-z]/i.test(s) && !VIETNAMESE.test(s);
}

/**
 * What the card asks, from the languages of its two sides:
 * - English → Vietnamese: a word to learn ("plague → bệnh dịch").
 * - Vietnamese → English: the test's wording for an idea ("đừng để đến phút cuối → must book in advance").
 * - English → English: a paraphrase ("hauled → pulled").
 */
/** "laid on top of" → a regex that finds it in the test text (any case, ’ or ', any spacing). */
function phraseRegex(phrase: string): RegExp | null {
  const p = phrase.trim();
  if (!p) return null;
  const body = p
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/['’]/g, "['’]")
    .replace(/\s+/g, "\\s+");
  return new RegExp(body, "i");
}

/** The test text with `phrase` in bold (plain text when it is not in there). */
function Highlighted({ text, phrase }: { text: string; phrase: string }) {
  const re = phraseRegex(phrase);
  const m = re ? re.exec(text) : null;
  if (!m) return <>{text}</>;
  return (
    <>
      {text.slice(0, m.index)}
      <mark className="rounded bg-amber-100 px-0.5 font-semibold text-zinc-900 dark:bg-amber-400/25 dark:text-amber-100">
        {m[0]}
      </mark>
      {text.slice(m.index + m[0].length)}
    </>
  );
}

/** Front is words from the question and back is words from the passage / transcript. */
function isTestPair(card: IeltsParaphraseCard, ctx: CardQuestionContext | undefined): boolean {
  if (!ctx || !card.back) return false;
  const front = phraseRegex(card.front);
  const back = phraseRegex(card.back);
  return Boolean(
    front && back && front.test(`${ctx.questionText} ${ctx.answer}`) && back.test(ctx.evidence),
  );
}

function cardKind(card: IeltsParaphraseCard): "meaning" | "english" | "paraphrase" {
  if (card.back && VIETNAMESE.test(card.back)) return "meaning";
  if (VIETNAMESE.test(card.front)) return "english";
  return "paraphrase";
}

export function CardSession({ cards, onReview, onEdit, onDelete, onClose }: Props) {
  const { t, errorText } = useMistakesT();
  const [queue, setQueue] = useState(() => cards.slice(0, CARD_DAILY_LIMIT));
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tally, setTally] = useState({ remember: 0, forget: 0 });
  const [contexts, setContexts] = useState<Record<string, CardQuestionContext>>({});
  const [editing, setEditing] = useState<{ front: string; back: string; meaning: string } | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const card = queue[index] ?? null;

  // The test question behind each card (one request for the whole session; optional).
  useEffect(() => {
    const ids = queue.map((c) => c.id);
    if (ids.length === 0) return;
    let cancelled = false;
    void authFetch(`/api/ielts-mistakes/cards/context?ids=${ids.join(",")}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { contexts?: Record<string, CardQuestionContext> } | null) => {
        if (!cancelled && data?.contexts) setContexts(data.contexts);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // Only once: the queue is fixed when the session opens (edits keep the same ids).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const moveOn = () => {
    setFlipped(false);
    setEditing(null);
    setConfirmingDelete(false);
  };

  const answer = async (review: "remember" | "forget") => {
    if (!card || saving || editing) return;
    setSaving(true);
    try {
      await onReview(card.id, review);
      setTally((t) => ({ ...t, [review]: t[review] + 1 }));
      moveOn();
      setIndex((i) => i + 1);
    } catch (e) {
      toast.error(errorText(e, "saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const saveEdit = async () => {
    if (!card || !editing || saving) return;
    const front = editing.front.trim();
    if (!front) {
      toast.error(t("err_card_front_required"));
      return;
    }
    setSaving(true);
    try {
      const updated = await onEdit(card.id, {
        front,
        back: editing.back.trim(),
        meaning: editing.meaning.trim(),
      });
      setQueue((q) => q.map((c) => (c.id === updated.id ? updated : c)));
      setEditing(null);
      setFlipped(true);
      toast.success(t("saved"));
    } catch (e) {
      toast.error(errorText(e, "saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const deleteCard = async () => {
    if (!card || saving) return;
    setSaving(true);
    try {
      await onDelete(card.id);
      // The next card slides into this index.
      setQueue((q) => q.filter((c) => c.id !== card.id));
      moveOn();
      toast.success(t("deleted"));
    } catch (e) {
      toast.error(errorText(e, "saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  // Keyboard: Space flips, 1 = forgot, 2 = remembered (off while editing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
      if (editing) return;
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

  const ctx = contexts[card.id];
  const testPair = isTestPair(card, ctx);
  const listening = ctx?.skill === "listening";
  const kind = cardKind(card);
  const prompt = testPair
    ? t(listening ? "cardPromptRecording" : "cardPromptPassage")
    : kind === "meaning"
      ? t("cardPromptMeaning")
      : kind === "english"
        ? t("cardPromptEnglish")
        : t("cardPrompt");
  const thinkHint = testPair
    ? t(listening ? "cardThinkRecording" : "cardThinkPassage")
    : kind === "meaning"
      ? t("cardThinkMeaning")
      : kind === "english"
        ? t("cardThinkEnglish")
        : t("cardThinkFirst");

  const footer = editing ? (
    <>
      <button type="button" className={btnSecondary} onClick={() => setEditing(null)} disabled={saving}>
        {t("cancel")}
      </button>
      <button type="button" className={btnPrimary} onClick={() => void saveEdit()} disabled={saving}>
        {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
        {t("save")}
      </button>
    </>
  ) : flipped ? (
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
  );

  return (
    <ModalShell
      title={`${t("cardSessionTitle")} · ${index + 1}/${queue.length}`}
      onClose={onClose}
      footer={footer}
    >
      {editing ? (
        <div className="space-y-3">
          <div>
            <label className={labelClass} htmlFor="card-edit-front">
              {t("cardFront")}
            </label>
            <AutoTextarea
              id="card-edit-front"
              value={editing.front}
              maxLength={300}
              autoFocus
              onChange={(e) => setEditing((d) => (d ? { ...d, front: e.target.value } : d))}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="card-edit-back">
              {t("cardBack")}
            </label>
            <AutoTextarea
              id="card-edit-back"
              value={editing.back}
              maxLength={300}
              onChange={(e) => setEditing((d) => (d ? { ...d, back: e.target.value } : d))}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="card-edit-meaning">
              {t("cardMeaning")}
            </label>
            <AutoTextarea
              id="card-edit-meaning"
              value={editing.meaning}
              maxLength={300}
              onChange={(e) => setEditing((d) => (d ? { ...d, meaning: e.target.value } : d))}
            />
          </div>
          {ctx ? <QuestionContext ctx={ctx} /> : null}
        </div>
      ) : (
        <>
          <div
            className="flex min-h-[14rem] cursor-pointer flex-col items-center justify-center gap-4 rounded-2xl border border-sky-100 bg-gradient-to-br from-sky-50 to-white px-5 py-8 text-center dark:border-sky-500/20 dark:from-sky-500/10 dark:to-zinc-900"
            onClick={() => setFlipped((f) => !f)}
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-sky-700/70 dark:text-sky-300/70">
              {prompt}
            </p>
            <p className="text-xl font-bold leading-snug text-zinc-900 dark:text-zinc-50">
              {card.front}
              {speakable(card.front)}
            </p>
            {testPair && ctx && !flipped ? (
              <p className="max-w-md text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
                <Highlighted text={ctx.questionText} phrase={card.front} />
              </p>
            ) : null}
            {flipped ? (
              <>
                <div className="h-px w-16 bg-sky-200 dark:bg-sky-500/30" />
                <p className="text-lg font-semibold leading-snug text-sky-800 dark:text-sky-200">
                  {card.back || "—"}
                  {card.back ? speakable(card.back) : null}
                </p>
                {card.meaning ? (
                  <p className="text-sm text-zinc-500 dark:text-zinc-400">{card.meaning}</p>
                ) : null}
              </>
            ) : (
              <p className="text-xs text-zinc-400">{thinkHint}</p>
            )}
            {card.context ? (
              <p className="text-[11px] text-zinc-400">
                {card.context}
                {ctx && !card.context.includes(ctx.label) ? ` · ${ctx.label}` : ""}
              </p>
            ) : null}
          </div>

          {/* The question it came from: after the flip, so it never gives the answer away. */}
          {flipped && ctx ? (
            <QuestionContext ctx={ctx} front={testPair ? card.front : ""} back={testPair ? card.back : ""} />
          ) : null}

          <div className="mt-3 flex items-center justify-end gap-1">
            {confirmingDelete ? (
              <>
                <button type="button" className={btnGhost} onClick={() => setConfirmingDelete(false)} disabled={saving}>
                  {t("cancel")}
                </button>
                <button
                  type="button"
                  className={`${btnGhost} text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10`}
                  onClick={() => void deleteCard()}
                  disabled={saving}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                  {t("confirmDelete")}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className={btnGhost}
                  onClick={() => setEditing({ front: card.front, back: card.back, meaning: card.meaning })}
                  disabled={saving}
                >
                  <Pencil className="h-4 w-4" aria-hidden />
                  {t("edit")}
                </button>
                <button type="button" className={btnGhost} onClick={() => setConfirmingDelete(true)} disabled={saving}>
                  <Trash2 className="h-4 w-4" aria-hidden />
                  {t("delete")}
                </button>
              </>
            )}
          </div>
        </>
      )}
    </ModalShell>
  );
}

function QuestionContext({
  ctx,
  front = "",
  back = "",
}: {
  ctx: CardQuestionContext;
  /** Phrases to mark in the question / evidence. */
  front?: string;
  back?: string;
}) {
  const { t } = useMistakesT();
  const row = (label: string, text: string, strong = false, phrase = "") =>
    text ? (
      <div className="grid grid-cols-[5.5rem_1fr] gap-2">
        <dt className="text-xs font-semibold leading-relaxed text-zinc-500 dark:text-zinc-400">{label}</dt>
        <dd
          className={`leading-relaxed ${
            strong ? "font-semibold text-emerald-700 dark:text-emerald-300" : "text-zinc-700 dark:text-zinc-200"
          }`}
        >
          <Highlighted text={text} phrase={phrase} />
        </dd>
      </div>
    ) : null;
  return (
    <div className="mt-3 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm dark:border-zinc-700 dark:bg-zinc-800/50">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
        {t("cardInTest")} · {ctx.label}
      </p>
      <dl className="space-y-1.5">
        {row(t("cardQuestion"), ctx.questionText, false, front)}
        {row(t("cardEvidence"), ctx.evidence, false, back)}
        {row(t("cardAnswer"), ctx.answer, true)}
      </dl>
    </div>
  );
}
