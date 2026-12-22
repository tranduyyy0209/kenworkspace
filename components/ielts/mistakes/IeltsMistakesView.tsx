"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BookOpenCheck, Layers, Loader2, NotebookPen, Plus, RotateCcw, SpellCheck } from "lucide-react";
import { toast } from "react-toastify";
import { authFetch, useAuthModal } from "@/lib/auth-context";
import { SPELLING_DAILY_LIMIT } from "@/lib/ielts-mistakes/spelling";
import { REDO_DAILY_LIMIT, CARD_DAILY_LIMIT, REDO_DONE_STAGE } from "@/lib/ielts-mistakes/schedule";
import type { IeltsMistake } from "@/lib/ielts-mistakes/types";
import { isParaphraseCard, useIeltsMistakes } from "@/components/ielts/mistakes/use-ielts-mistakes";
import { MistakeRules } from "@/components/ielts/mistakes/MistakeRules";
import { MistakeList, type MistakeFilter } from "@/components/ielts/mistakes/MistakeList";
import { CardList } from "@/components/ielts/mistakes/CardList";
import { ImportButton } from "@/components/ielts/mistakes/ImportButton";
import { MistakeFormModal } from "@/components/ielts/mistakes/MistakeFormModal";
import { RedoSession } from "@/components/ielts/mistakes/RedoSession";
import { CardSession } from "@/components/ielts/mistakes/CardSession";
import { SpellingSession } from "@/components/ielts/mistakes/SpellingSession";
import { btnPrimary, btnSecondary } from "@/components/ielts/mistakes/mistake-ui";
import { useMistakesT } from "@/components/ielts/mistakes/mistakes-i18n";
import { dailyTaskLocalDate } from "@/lib/daily-task-date";
import { markMistakeLogDailyTask } from "@/lib/daily-ielts-mistake-log-task";

type Session =
  | { kind: "redo"; items: IeltsMistake[] }
  | { kind: "cards" }
  | { kind: "spelling" }
  | { kind: "add" }
  | { kind: "edit"; mistake: IeltsMistake }
  | null;

function TodayTile({
  icon,
  title,
  count,
  unit,
  hint,
  action,
  onStart,
  tone,
  busy = false,
}: {
  icon: ReactNode;
  title: string;
  count: number;
  unit: string;
  hint: string;
  action: string;
  onStart: () => void;
  tone: string;
  /** Shown instead of the action while the tile is not ready yet. */
  busy?: string | false;
}) {
  return (
    <div className="flex flex-col rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900">
      <div className="flex items-center gap-2">
        <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${tone}`}>{icon}</span>
        <h3 className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">{title}</h3>
      </div>
      <p className="mt-3 text-2xl font-bold tabular-nums text-zinc-900 dark:text-zinc-50">
        {count} <span className="text-sm font-medium text-zinc-500">{unit}</span>
      </p>
      <p className="mt-0.5 min-h-[2rem] text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">{hint}</p>
      <button
        type="button"
        className={`${count > 0 ? btnPrimary : btnSecondary} mt-3`}
        onClick={onStart}
        disabled={count === 0 || Boolean(busy)}
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
        {busy || action}
      </button>
    </div>
  );
}

/** The soonest future due date, or null. */
function nextDue(dates: (string | null)[], now: number): string | null {
  const future = dates
    .filter((d): d is string => Boolean(d))
    .map((d) => Date.parse(d))
    .filter((t) => Number.isFinite(t) && t > now)
    .sort((a, b) => a - b);
  return future.length ? new Date(future[0]).toISOString() : null;
}

export function IeltsMistakesView() {
  const api = useIeltsMistakes();
  const { t, due, errorText } = useMistakesT();

  // Cards not yet tidied by the AI (new or imported): tidy them once, before reviewing.
  const [refining, setRefining] = useState(false);
  const refineStartedRef = useRef(false);
  const { refineCards } = api;
  const needsRefine = api.state === "ready" && api.cards.some((c) => c.mistakeId && !c.refinedAt);
  useEffect(() => {
    if (!needsRefine || refineStartedRef.current) return;
    refineStartedRef.current = true;
    setRefining(true);
    void refineCards()
      .catch(() => 0)
      .finally(() => setRefining(false));
  }, [needsRefine, refineCards]);

  // Then, once per visit: vocabulary cards → Flashcards; paraphrase cards get
  // their quiz data (pattern, tip, distractors).
  const prepareStartedRef = useRef(false);
  const { prepareCards } = api;
  const readyToPrepare = api.state === "ready" && !needsRefine && !refining;
  useEffect(() => {
    if (!readyToPrepare || prepareStartedRef.current) return;
    prepareStartedRef.current = true;
    void prepareCards().catch(() => undefined);
  }, [readyToPrepare, prepareCards]);
  const allDone = (dates: (string | null)[]) => {
    const next = nextDue(dates, api.now);
    return t("tileAllDone", { next: next ? t("tileNext", { when: due(next, api.now) }) : "" }).trim();
  };
  const { openAuthModal } = useAuthModal();
  const [session, setSession] = useState<Session>(null);
  const [filter, setFilter] = useState<MistakeFilter>({ skill: "all", category: "all", query: "" });

  // Spelling words due today (seeded from the log, Listening near-misses and the common list).
  const [spellingDue, setSpellingDue] = useState<number | null>(null);
  const spellingSeedKey = api.state === "ready" ? api.mistakes.length : -1;
  useEffect(() => {
    if (spellingSeedKey < 0 || session?.kind === "spelling") return;
    let cancelled = false;
    void authFetch("/api/ielts-mistakes/spelling?count=1")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { due?: number } | null) => {
        if (!cancelled && typeof data?.due === "number") setSpellingDue(Math.min(data.due, SPELLING_DAILY_LIMIT));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [spellingSeedKey, session?.kind]);

  const stats = useMemo(() => {
    const redoable = api.mistakes.filter((m) => m.redoDueAt || m.redoStage >= REDO_DONE_STAGE);
    const done = api.mistakes.filter((m) => m.redoStage >= REDO_DONE_STAGE).length;
    return { redoable: redoable.length, done };
  }, [api.mistakes]);

  // Daily task "Mistake log": done once today's share is cleared: every question and
  // card due today, or the daily limit of each (the rest waits for tomorrow).
  const todayCleared = useMemo(() => {
    if (api.state !== "ready" || (api.mistakes.length === 0 && api.cards.length === 0)) return false;
    const today = dailyTaskLocalDate(new Date(api.now));
    const isToday = (iso: string | null) => Boolean(iso) && dailyTaskLocalDate(new Date(iso!)) === today;
    const redoneToday = api.mistakes.filter((m) => isToday(m.redoLastAt)).length;
    const reviewedToday = api.cards.filter((c) => isToday(c.lastReviewedAt)).length;
    const redoOk = api.dueRedo.length === 0 || redoneToday >= REDO_DAILY_LIMIT;
    const cardsOk = api.dueCards.length === 0 || reviewedToday >= CARD_DAILY_LIMIT;
    return redoOk && cardsOk;
  }, [api.state, api.mistakes, api.cards, api.dueRedo, api.dueCards, api.now]);

  useEffect(() => {
    if (todayCleared) markMistakeLogDailyTask();
  }, [todayCleared]);

  const closeSession = () => {
    setSession(null);
    api.refreshNow();
  };

  if (api.state === "signed_out") {
    return (
      <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-zinc-700 dark:bg-zinc-900">
        <p className="text-sm text-zinc-600 dark:text-zinc-300">{t("signedOut")}</p>
        <button type="button" className={`${btnPrimary} mt-4`} onClick={() => openAuthModal()}>
          {t("logIn")}
        </button>
      </div>
    );
  }

  if (api.state === "loading") {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-sm text-zinc-500">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {t("loading")}
      </div>
    );
  }

  if (api.state === "missing_table") {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
        <p className="font-semibold">{t("missingTableTitle")}</p>
        <p className="mt-1">
          {t("missingTableBody")
            .split("{file}")
            .flatMap((chunk, i) =>
              i === 0
                ? [chunk]
                : [
                    <code key={i} className="rounded bg-white/70 px-1 dark:bg-black/30">
                      scripts/sql/ielts_mistakes.sql
                    </code>,
                    chunk,
                  ],
            )}
        </p>
      </div>
    );
  }

  if (api.state === "error") {
    return (
      <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-zinc-700 dark:bg-zinc-900">
        <p className="text-sm text-zinc-600 dark:text-zinc-300">{errorText(api.error, "err_load_failed")}</p>
        <button type="button" className={`${btnSecondary} mt-4`} onClick={() => void api.reload()}>
          {t("retry")}
        </button>
      </div>
    );
  }

  const empty = api.mistakes.length === 0 && api.cards.length === 0;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-rose-500 to-rose-600 text-white shadow-md shadow-rose-500/25">
            <NotebookPen className="h-4 w-4" aria-hidden />
          </span>
          <div>
            <h1 className="text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-lg">{t("pageTitle")}</h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {empty
                ? t("pageIntro")
                : t("pageStats", { mistakes: api.mistakes.length, redoable: stats.redoable, done: stats.done })}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {!empty ? <ImportButton onDone={() => void api.reload()} /> : null}
          <button type="button" className={btnPrimary} onClick={() => setSession({ kind: "add" })}>
            <Plus className="h-4 w-4" aria-hidden /> {t("logMistake")}
          </button>
        </div>
      </div>

      {empty ? (
        <div className="rounded-2xl border border-dashed border-rose-200 bg-rose-50/50 p-6 text-center dark:border-rose-500/30 dark:bg-rose-500/5">
          <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">{t("emptyTitle")}</p>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
            {t("emptyBody")}
          </p>
          <div className="mt-4 flex justify-center">
            <ImportButton primary onDone={() => void api.reload()} />
          </div>
        </div>
      ) : (
        <>
          {/* Today */}
          <div className="grid gap-3 sm:grid-cols-3">
            <TodayTile
              icon={<RotateCcw className="h-4 w-4" aria-hidden />}
              tone="bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
              title={t("tileRedoTitle")}
              count={Math.min(api.dueRedo.length, REDO_DAILY_LIMIT)}
              unit={t("tileRedoUnit")}
              hint={
                api.dueRedo.length > REDO_DAILY_LIMIT
                  ? t("tileMoreTomorrow", { n: api.dueRedo.length - REDO_DAILY_LIMIT })
                  : api.dueRedo.length === 0
                    ? allDone(api.mistakes.map((m) => m.redoDueAt))
                    : t("tileRedoHint")
              }
              action={t("start")}
              onStart={() => setSession({ kind: "redo", items: api.dueRedo })}
            />
            <TodayTile
              icon={<Layers className="h-4 w-4" aria-hidden />}
              tone="bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300"
              title={t("tileCardsTitle")}
              count={Math.min(api.dueCards.length, CARD_DAILY_LIMIT)}
              unit={t("tileCardsUnit")}
              hint={
                api.dueCards.length > CARD_DAILY_LIMIT
                  ? t("tileMoreTomorrow", { n: api.dueCards.length - CARD_DAILY_LIMIT })
                  : api.dueCards.length === 0
                    ? allDone(api.cards.map((c) => c.dueAt))
                    : t("tileCardsHint")
              }
              action={t("reviewNow")}
              busy={refining ? t("tidyingCards") : false}
              onStart={() => setSession({ kind: "cards" })}
            />
            <TodayTile
              icon={<SpellCheck className="h-4 w-4" aria-hidden />}
              tone="bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
              title={t("tileSpellingTitle")}
              count={spellingDue ?? 0}
              unit={t("tileSpellingUnit")}
              hint={t("tileSpellingHint")}
              action={t("practise")}
              onStart={() => setSession({ kind: "spelling" })}
            />
          </div>

          <MistakeRules
            mistakes={api.mistakes}
            now={api.now}
            onPickRule={(id) => {
              setFilter({ skill: "all", category: id, query: "" });
              document.getElementById("mistake-list")?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
          />

          <div id="mistake-list" className="scroll-mt-4">
            <MistakeList
              mistakes={api.mistakes}
              now={api.now}
              filter={filter}
              onFilterChange={setFilter}
              onEdit={(m) => setSession({ kind: "edit", mistake: m })}
              onDelete={async (m) => {
                await api.remove(m.id);
                toast.success(t("deleted"));
              }}
              onRedo={(m) => setSession({ kind: "redo", items: [m] })}
            />
          </div>

          <CardList
            cards={api.cards.filter(isParaphraseCard)}
            now={api.now}
            onAdd={(v) => api.addCard({ ...v, context: t("ownCardContext") })}
            onEdit={(id, v) => api.patchCard(id, v)}
            onDelete={(id) => api.removeCard(id)}
          />

          <p className="flex items-start gap-1.5 px-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            <BookOpenCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            {t("reviewHint")}
          </p>
        </>
      )}

      {session?.kind === "redo" ? (
        <RedoSession items={session.items} onRecord={api.recordRedo} onClose={closeSession} />
      ) : null}
      {session?.kind === "cards" ? (
        <CardSession
          cards={api.dueCards}
          allCards={api.cards.filter(isParaphraseCard)}
          onCardsUpdated={api.mergeCards}
          onReview={(id, review) => api.patchCard(id, { review })}
          onEdit={(id, patch) => api.patchCard(id, patch)}
          onDelete={(id) => api.removeCard(id)}
          onClose={closeSession}
        />
      ) : null}
      {session?.kind === "spelling" ? <SpellingSession onClose={closeSession} /> : null}
      {session?.kind === "add" ? (
        <MistakeFormModal onClose={closeSession} onSave={(input) => api.add(input)} />
      ) : null}
      {session?.kind === "edit" ? (
        <MistakeFormModal
          mistake={session.mistake}
          onClose={closeSession}
          onSave={(input) => {
            // Only send what the form edits; never the card or source.
            const { card: _card, source: _source, ...patch } = input;
            void _card;
            void _source;
            return api.update(session.mistake.id, patch);
          }}
        />
      ) : null}
    </div>
  );
}
