"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Eye, Loader2, Pencil, Trash2, X } from "lucide-react";
import { toast } from "react-toastify";
import { authFetch } from "@/lib/auth-context";
import { CARD_DAILY_LIMIT } from "@/lib/ielts-mistakes/schedule";
import type { IeltsParaphraseCard, ParaphrasePattern } from "@/lib/ielts-mistakes/types";
import type { CardQuestionContext } from "@/lib/ielts-mistakes/question-types";
import { GAP, splitGapLead, type CardQuiz } from "@/lib/ielts-mistakes/card-quiz";
import { ClipAudioPlayer } from "@/components/ielts/mistakes/ClipAudioPlayer";
import {
  AutoTextarea,
  ModalShell,
  btnGhost,
  btnPrimary,
  btnSecondary,
  labelClass,
} from "@/components/ielts/mistakes/mistake-ui";
import { countBefore, type DayResults } from "@/components/ielts/mistakes/day-results";
import { useMistakesT } from "@/components/ielts/mistakes/mistakes-i18n";

type Props = {
  /** Due cards, in review order (paraphrase cards only). */
  cards: IeltsParaphraseCard[];
  /** Today's earlier answers: the count and the result go on from there. */
  before: DayResults<IeltsParaphraseCard>;
  /** Every paraphrase card: wrong answers come from here when a card has no distractors yet. */
  allCards: IeltsParaphraseCard[];
  onReview: (id: string, review: "remember" | "forget") => Promise<unknown>;
  onEdit: (id: string, patch: { front: string; back: string; meaning: string }) => Promise<IeltsParaphraseCard>;
  onDelete: (id: string) => Promise<unknown>;
  /** Cards the quiz enriched (pattern, tip, distractors): saved back into the list. */
  onCardsUpdated: (cards: IeltsParaphraseCard[]) => void;
  onClose: () => void;
};

/** How long the quiz waits for its data before starting with what it has. */
const PREPARE_TIMEOUT_MS = 15_000;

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

/** The test text with `phrase` marked (plain text when it is not in there). */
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

/** The question with its gap; once answered, the right words stand in it. */
function GapText({ text, filled }: { text: string; filled: string }) {
  const [before, after] = text.split(GAP);
  return (
    <>
      {before}
      <span
        className={`mx-0.5 border-b-2 px-1 font-semibold ${
          filled ? "border-emerald-400 text-emerald-700 dark:text-emerald-300" : "border-sky-400 text-sky-600"
        }`}
      >
        {filled || "\u2003?\u2003"}
      </span>
      {after}
    </>
  );
}

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** The right answer plus up to three wrong ones: the test's own options, the card's traps, else other cards' wording. */
function buildOptions(card: IeltsParaphraseCard, all: IeltsParaphraseCard[], quiz: CardQuiz | null): string[] {
  if (quiz && !quiz.gap) return shuffle([quiz.right, ...shuffle(quiz.wrong).slice(0, 3)]);
  const right = card.front.trim();
  const seen = new Set([right.toLowerCase()]);
  const wrong: string[] = [];
  const add = (s: string) => {
    const v = s.trim();
    if (v && !seen.has(v.toLowerCase()) && wrong.length < 3) {
      seen.add(v.toLowerCase());
      wrong.push(v);
    }
  };
  card.distractors.forEach(add);
  for (const other of shuffle(all)) {
    if (wrong.length >= 3) break;
    if (other.id !== card.id) add(other.front);
  }
  return shuffle([right, ...wrong]);
}

export function CardSession({ cards, before, allCards, onReview, onEdit, onDelete, onCardsUpdated, onClose }: Props) {
  const { t, errorText } = useMistakesT();
  const [queue, setQueue] = useState(() => cards.slice(0, CARD_DAILY_LIMIT));
  const [index, setIndex] = useState(0);
  const [preparing, setPreparing] = useState(true);
  const [contexts, setContexts] = useState<Record<string, CardQuestionContext>>({});
  const [picked, setPicked] = useState<string | null>(null);
  const [showText, setShowText] = useState(false);
  /** The sentences before and after the marked one. */
  const [showAround, setShowAround] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tally, setTally] = useState({ right: before.right, wrong: before.missed.length });
  const [doneBefore] = useState(() => countBefore(before));
  const [missed, setMissed] = useState<IeltsParaphraseCard[]>(before.missed);
  const [editing, setEditing] = useState<{ front: string; back: string; meaning: string } | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  /** The question is fixed per card once shown, so nothing changes under the cursor. */
  const askedRef = useRef(new Map<string, { quiz: CardQuiz | null; options: string[]; right: string }>());
  const card = queue[index] ?? null;

  // Before the first card: the question / sentence (with its audio) for every
  // card, and quiz data for cards that have none yet. Capped, so a slow
  // network only means fewer extras.
  useEffect(() => {
    const ids = queue.map((c) => c.id);
    if (ids.length === 0) {
      setPreparing(false);
      return;
    }
    let cancelled = false;
    const needEnrich = queue.filter((c) => c.distractors.length < 3).map((c) => c.id);
    const loadContexts = authFetch(`/api/ielts-mistakes/cards/context?audio=1&ids=${ids.join(",")}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { contexts?: Record<string, CardQuestionContext> } | null) => {
        if (!cancelled && data?.contexts) setContexts(data.contexts);
      })
      .catch(() => undefined);
    const enrich = needEnrich.length
      ? authFetch("/api/ielts-mistakes/cards/enrich", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: needEnrich }),
        })
          .then((res) => (res.ok ? res.json() : null))
          .then((data: { cards?: IeltsParaphraseCard[] } | null) => {
            if (cancelled || !data?.cards?.length) return;
            const byId = new Map(data.cards.map((c) => [c.id, c]));
            setQueue((q) => q.map((c) => byId.get(c.id) ?? c));
            onCardsUpdated(data.cards);
          })
          .catch(() => undefined)
      : Promise.resolve();
    const timeout = new Promise((r) => setTimeout(r, PREPARE_TIMEOUT_MS));
    void Promise.race([Promise.all([loadContexts, enrich]), timeout]).then(() => {
      if (!cancelled) setPreparing(false);
    });
    return () => {
      cancelled = true;
    };
    // Only once: the queue is fixed when the session opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { quiz, options, right } = useMemo(() => {
    if (!card || preparing) return { quiz: null, options: [], right: "" };
    const cached = askedRef.current.get(card.id);
    if (cached) return cached;
    const q = contexts[card.id]?.quiz ?? null;
    const asked = { quiz: q, options: buildOptions(card, allCards, q), right: q?.right ?? card.front.trim() };
    askedRef.current.set(card.id, asked);
    return asked;
  }, [card, allCards, preparing, contexts]);

  const answered = picked !== null;
  const correct = answered && picked === right;

  // The answer is saved in the background: the next card never waits for it.
  const pick = (option: string) => {
    if (!card || answered) return;
    setPicked(option);
    const ok = option === right;
    setTally((s) => (ok ? { ...s, right: s.right + 1 } : { ...s, wrong: s.wrong + 1 }));
    if (!ok) setMissed((m) => [...m, card]);
    onReview(card.id, ok ? "remember" : "forget").catch((e) => toast.error(errorText(e, "saveFailed")));
  };

  const next = () => {
    setPicked(null);
    setShowText(false);
    setShowAround(false);
    setEditing(null);
    setConfirmingDelete(false);
    setIndex((i) => i + 1);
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
      const updated = await onEdit(card.id, { front, back: editing.back.trim(), meaning: editing.meaning.trim() });
      setQueue((q) => q.map((c) => (c.id === updated.id ? updated : c)));
      setEditing(null);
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
      setQueue((q) => q.filter((c) => c.id !== card.id));
      setPicked(null);
      setShowText(false);
      setShowAround(false);
      setConfirmingDelete(false);
      toast.success(t("deleted"));
    } catch (e) {
      toast.error(errorText(e, "saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  // Keyboard: 1–4 pick an answer, Enter goes on.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
      if (editing || preparing) return;
      if (!answered && /^[1-4]$/.test(e.key)) {
        const option = options[Number(e.key) - 1];
        if (option) void pick(option);
      } else if (answered && e.key === "Enter") {
        e.preventDefault();
        next();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (preparing) {
    return (
      <ModalShell title={t("cardSessionTitle")} onClose={onClose}>
        <div className="flex flex-col items-center gap-3 py-10 text-sm text-zinc-500 dark:text-zinc-400">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
          {t("quizPreparing")}
        </div>
      </ModalShell>
    );
  }

  if (!card) {
    return (
      <ModalShell title={t("cardSessionTitle")} onClose={onClose}>
        <div className="py-6 text-center">
          <p className="text-lg font-bold text-zinc-900 dark:text-zinc-50">{t("doneToday")}</p>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">
            {t("quizTally", { right: tally.right, total: tally.right + tally.wrong })}
          </p>
          {missed.length ? (
            <div className="mx-auto mt-4 max-w-md rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-left text-sm dark:border-zinc-700 dark:bg-zinc-800/50">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-400">{t("quizMissedTitle")}</p>
              <ul className="space-y-1.5">
                {missed.map((c) => (
                  <li key={c.id} className="leading-relaxed text-zinc-700 dark:text-zinc-200">
                    <span className="font-semibold">{c.back}</span>
                    <span className="text-zinc-400"> = </span>
                    {c.front}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <p className="mx-auto mt-3 max-w-sm text-xs text-zinc-500 dark:text-zinc-400">{t("cardDoneHint")}</p>
          <button type="button" className={`${btnPrimary} mt-5`} onClick={onClose}>
            {t("close")}
          </button>
        </div>
      </ModalShell>
    );
  }

  const ctx = contexts[card.id];
  const audio = ctx?.skill === "listening" ? ctx.audio ?? null : null;
  // The sentence from the test, when it really holds the card's wording.
  const backRe = phraseRegex(card.back);
  const sentence = ctx?.evidence && backRe?.test(ctx.evidence) ? ctx.evidence : "";
  const textVisible = !audio || showText || answered;
  const around = sentence ? ctx?.around ?? null : null;
  const hasMore = Boolean(around?.before || around?.after);
  const gapLead = quiz?.gap ? splitGapLead(quiz.lead) : null;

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
  ) : answered ? (
    <button type="button" className={btnPrimary} onClick={next} autoFocus>
      {index + 1 < queue.length ? t("quizNext") : t("seeResult")} <span className="text-xs opacity-70">(Enter)</span>
    </button>
  ) : null;

  return (
    <ModalShell title={`${t("cardSessionTitle")} · ${doneBefore + index + 1}/${doneBefore + queue.length}`} onClose={onClose} footer={footer}>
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
        </div>
      ) : (
        <>
          {/* What the test said: heard (Listening) or read (Reading). */}
          <div className="rounded-2xl border border-sky-100 bg-gradient-to-br from-sky-50 to-white px-5 py-5 dark:border-sky-500/20 dark:from-sky-500/10 dark:to-zinc-900">
            {audio || !card.context ? (
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-sky-700/70 dark:text-sky-300/70">
                {audio ? t("quizPromptListen") : t("quizPromptRead")}
              </p>
            ) : null}
            {card.context ? <p className="text-xs text-zinc-500 dark:text-zinc-400">{card.context}</p> : null}
            {audio ? (
              <div className="mt-3">
                <ClipAudioPlayer
                  key={card.id}
                  urls={audio.urls}
                  startSec={audio.startSec}
                  endSec={audio.endSec}
                  autoPlay
                />
              </div>
            ) : null}
            {textVisible ? (
              <p className="mt-3 text-base leading-relaxed text-zinc-800 dark:text-zinc-100">
                {sentence ? (
                  <>
                    {showAround && around?.before ? (
                      <span className="text-zinc-500 dark:text-zinc-400">{around.before} </span>
                    ) : null}
                    {around?.lead ? `${around.lead} ` : null}
                    <Highlighted text={sentence} phrase={card.back} />
                    {around?.tail ? `${/^[.,;:!?]/.test(around.tail) ? "" : " "}${around.tail}` : null}
                    {showAround && around?.after ? (
                      <span className="text-zinc-500 dark:text-zinc-400"> {around.after}</span>
                    ) : null}
                  </>
                ) : (
                  <span className="text-xl font-bold text-zinc-900 dark:text-zinc-50">{card.back}</span>
                )}
              </p>
            ) : (
              <button type="button" className={`${btnGhost} mt-2`} onClick={() => setShowText(true)}>
                <Eye className="h-4 w-4" aria-hidden />
                {t("quizShowText")}
              </button>
            )}
            {textVisible && hasMore ? (
              <button
                type="button"
                className="mt-2 text-xs font-medium text-sky-700 hover:underline dark:text-sky-300"
                onClick={() => setShowAround((v) => !v)}
              >
                {t(showAround ? "quizLessContext" : "quizMoreContext")}
              </button>
            ) : null}
          </div>

          <p className="mt-4 text-sm font-semibold text-zinc-800 dark:text-zinc-100">
            {t(sentence && (!audio || showText) ? "quizQuestionYellow" : !quiz ? "quizQuestion" : quiz.gap ? "quizQuestionGap" : "quizQuestionTest")}
          </p>
          {quiz ? (
            <>
              {gapLead?.title ? (
                <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">{gapLead.title}</p>
              ) : null}
              <p className="mt-1 text-base leading-relaxed text-zinc-800 dark:text-zinc-100">
                {gapLead ? <GapText text={gapLead.text} filled={answered ? right : ""} /> : quiz.lead}
              </p>
            </>
          ) : null}
          <div className="mt-2 grid gap-2">
            {options.map((option, i) => {
              const isRight = option === right;
              const isPicked = picked === option;
              const tone = !answered
                ? "border-zinc-200 bg-white hover:border-sky-300 hover:bg-sky-50 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:border-sky-500/50 dark:hover:bg-sky-500/10"
                : isRight
                  ? "border-emerald-400 bg-emerald-50 text-emerald-900 dark:border-emerald-500/60 dark:bg-emerald-500/10 dark:text-emerald-100"
                  : isPicked
                    ? "border-rose-400 bg-rose-50 text-rose-900 dark:border-rose-500/60 dark:bg-rose-500/10 dark:text-rose-100"
                    : "border-zinc-200 bg-white opacity-60 dark:border-zinc-700 dark:bg-zinc-900";
              return (
                <button
                  key={option}
                  type="button"
                  disabled={answered}
                  onClick={() => void pick(option)}
                  className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${tone}`}
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-current text-xs font-semibold opacity-70">
                    {answered && isRight ? <Check className="h-3.5 w-3.5" aria-hidden /> : answered && isPicked ? <X className="h-3.5 w-3.5" aria-hidden /> : i + 1}
                  </span>
                  <span className="leading-snug">
                    {answered && isRight && quiz && !quiz.gap ? <Highlighted text={option} phrase={card.front} /> : option}
                  </span>
                </button>
              );
            })}
          </div>

          {answered ? (
            <div
              className={`mt-4 rounded-xl border px-4 py-3 text-sm ${
                correct
                  ? "border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/30 dark:bg-emerald-500/10"
                  : "border-rose-200 bg-rose-50/70 dark:border-rose-500/30 dark:bg-rose-500/10"
              }`}
            >
              <p className="font-semibold text-zinc-900 dark:text-zinc-50">
                {correct ? t("quizRight") : t("quizWrong")}{" "}
                <span className="font-normal text-zinc-700 dark:text-zinc-200">
                  «{card.back}» = «{card.front}»
                </span>
              </p>
              {card.pattern ? (
                <p className="mt-1.5">
                  <span className="mr-2 inline-flex rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-sky-800 ring-1 ring-sky-200 dark:bg-zinc-900/60 dark:text-sky-200 dark:ring-sky-500/30">
                    {t(`pattern_${card.pattern}` as `pattern_${ParaphrasePattern}`)}
                  </span>
                  <span className="text-zinc-700 dark:text-zinc-200">{card.tip}</span>
                </p>
              ) : null}
              {card.meaning ? <p className="mt-1.5 text-zinc-600 dark:text-zinc-300">{card.meaning}</p> : null}
              {ctx ? (
                <p className="mt-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                  {t("cardInTest")} · {ctx.label}: <Highlighted text={ctx.questionText} phrase={card.front} />
                  {ctx.answer ? (
                    <>
                      {" "}
                      → <span className="font-semibold text-emerald-700 dark:text-emerald-300">{ctx.answer}</span>
                    </>
                  ) : null}
                </p>
              ) : null}
            </div>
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
            ) : answered ? (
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
            ) : null}
          </div>
        </>
      )}
    </ModalShell>
  );
}
