"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BookHeart, BookOpenCheck, Check, Layers, Loader2, Mic, NotebookPen, PenLine, Plus, RotateCcw, SpellCheck } from "lucide-react";
import { toast } from "react-toastify";
import { authFetch, useAuthModal } from "@/lib/auth-context";
import { SPELLING_DAILY_LIMIT } from "@/lib/ielts-mistakes/spelling";
import {
  DIARY_MISTAKE_DAILY_LIMIT,
  compareDueDiaryMistakes,
  isDiaryMistakeDue,
  type DiaryMistake,
} from "@/lib/diary-mistakes/shared";
import {
  SPEAKING_REDO_DAILY_TASK_ID,
  speakingRedoShare,
  type SpeakingMistake,
} from "@/lib/speaking-mistakes/shared";
import { markDailyTask } from "@/components/daily-tasks/daily-tasks-auto-detect";
import { REDO_DAILY_LIMIT, CARD_DAILY_LIMIT, REDO_DONE_STAGE } from "@/lib/ielts-mistakes/schedule";
import type { IeltsMistake } from "@/lib/ielts-mistakes/types";
import { isParaphraseCard, useIeltsMistakes } from "@/components/ielts/mistakes/use-ielts-mistakes";
import { useDiaryMistakes } from "@/components/ielts/mistakes/use-diary-mistakes";
import { useSpeakingMistakes } from "@/components/ielts/mistakes/use-speaking-mistakes";
import { SpeakingMistakeSession } from "@/components/ielts/mistakes/SpeakingMistakeSession";
import { DiaryMistakeList } from "@/components/ielts/mistakes/DiaryMistakeList";
import { DiaryMistakeSession } from "@/components/ielts/mistakes/DiaryMistakeSession";
import { MistakeRules } from "@/components/ielts/mistakes/MistakeRules";
import { MistakeList, type MistakeFilter } from "@/components/ielts/mistakes/MistakeList";
import { CardList } from "@/components/ielts/mistakes/CardList";
import { ImportButton } from "@/components/ielts/mistakes/ImportButton";
import { MistakeFormModal } from "@/components/ielts/mistakes/MistakeFormModal";
import { RedoSession } from "@/components/ielts/mistakes/RedoSession";
import { CardSession } from "@/components/ielts/mistakes/CardSession";
import { SpellingSession, isPart1DrillDoneToday, markPart1DrillDoneToday } from "@/components/ielts/mistakes/SpellingSession";
import { btnPrimary, btnSecondary } from "@/components/ielts/mistakes/mistake-ui";
import { useMistakesT } from "@/components/ielts/mistakes/mistakes-i18n";
import { dailyTaskLocalDate } from "@/lib/daily-task-date";
import { IELTS_MISTAKE_LOG_DAILY_TARGET, syncMistakeLogDailyTask } from "@/lib/daily-ielts-mistake-log-task";
import { VOCAB_AI_COUNTER_KEY, VOCAB_AI_DAILY_TARGET } from "@/lib/vocab-ai-daily";
import { requestOpenVocabGatePopup } from "@/lib/vocab-gate-open";
import { useDailyTasks } from "@/components/daily-tasks/daily-tasks-context";

type Session =
  | { kind: "redo"; items: IeltsMistake[] }
  | { kind: "cards" }
  | { kind: "spelling" }
  | { kind: "diary"; items: DiaryMistake[]; doneBefore: number }
  | { kind: "speaking"; items: SpeakingMistake[]; doneBefore: number }
  | { kind: "add" }
  | { kind: "edit"; mistake: IeltsMistake }
  | null;

function TodayTile({
  icon,
  title,
  done,
  target,
  unit,
  extra,
  action,
  onStart,
  tone,
  busy = false,
  complete,
}: {
  icon: ReactNode;
  title: string;
  /** Done today, out of today's share (`target`); null while loading. */
  done: number | null;
  target: number | null;
  unit: string;
  /** Next to the count (e.g. the Part 1 drill chip). */
  extra?: ReactNode;
  action: string;
  onStart: () => void;
  tone: string;
  /** Shown instead of the action while the tile is not ready yet. */
  busy?: string | false;
  /** Today's share is done: green, and the button is locked until tomorrow. */
  complete: boolean;
}) {
  const { t } = useMistakesT();
  const loading = done == null || target == null;
  const pct = loading || target === 0 ? (complete ? 100 : 0) : Math.min(100, (done / target) * 100);
  return (
    <div
      className={`flex flex-col rounded-2xl border p-4 transition-colors ${
        complete
          ? "border-emerald-300 bg-emerald-50/60 dark:border-emerald-500/40 dark:bg-emerald-500/5"
          : "border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900"
      }`}
    >
      <div className="flex items-center gap-2">
        <span
          className={`flex h-8 w-8 items-center justify-center rounded-lg ${
            complete ? "bg-emerald-500 text-white" : tone
          }`}
        >
          {complete ? <Check className="h-4 w-4" strokeWidth={3} aria-hidden /> : icon}
        </span>
        <h3 className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">{title}</h3>
      </div>
      <div className="mt-3 flex items-baseline gap-1.5">
        <p
          className={`flex items-center gap-1 text-2xl font-bold tabular-nums ${
            complete ? "text-emerald-600 dark:text-emerald-400" : "text-zinc-900 dark:text-zinc-50"
          }`}
        >
          {loading ? "–" : `${Math.min(done, target)}/${target}`}
        </p>
        <span className="text-sm font-medium text-zinc-500">{unit}</span>
        {extra ? <span className="ml-auto">{extra}</span> : null}
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
        <div
          className={`h-full rounded-full transition-all ${complete ? "bg-emerald-500" : "bg-rose-500"}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <button
        type="button"
        className={`${complete ? btnSecondary : btnPrimary} mt-4`}
        onClick={onStart}
        disabled={complete || loading || Boolean(busy)}
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
        {complete ? <Check className="h-4 w-4 text-emerald-600" aria-hidden /> : null}
        {busy || (complete ? t("tileDone") : action)}
      </button>
    </div>
  );
}

export function IeltsMistakesView() {
  const api = useIeltsMistakes();
  const diary = useDiaryMistakes(api.state === "ready");
  const speaking = useSpeakingMistakes(api.state === "ready");
  const { t, errorText } = useMistakesT();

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
  const { openAuthModal } = useAuthModal();
  const [session, setSession] = useState<Session>(null);
  const [filter, setFilter] = useState<MistakeFilter>({ skill: "all", category: "all", query: "" });

  // Spelling words due today (seeded from the log, Listening near-misses and the common list).
  const [spelling, setSpelling] = useState<{ due: number; doneToday: number } | null>(null);
  const [drillDone, setDrillDone] = useState(false);
  useEffect(() => {
    setDrillDone(isPart1DrillDoneToday());
  }, [session?.kind]);
  const spellingSeedKey = api.state === "ready" ? api.mistakes.length : -1;
  useEffect(() => {
    if (spellingSeedKey < 0 || session?.kind === "spelling") return;
    let cancelled = false;
    const since = new Date();
    since.setHours(0, 0, 0, 0);
    void authFetch(`/api/ielts-mistakes/spelling?count=1&since=${encodeURIComponent(since.toISOString())}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { due?: number; doneToday?: number } | null) => {
        if (!cancelled && typeof data?.due === "number") setSpelling({ due: data.due, doneToday: data.doneToday ?? 0 });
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

  // Today's share of each tile: what is due now plus what was already done
  // today, up to the daily limit. Done = that share answered; nothing more today.
  // Check words (write a sentence with the day's words) counts on the daily-task counter.
  const dueDiary = useMemo(
    () => diary.items.filter((m) => isDiaryMistakeDue(m, api.now)).sort(compareDueDiaryMistakes),
    [diary.items, api.now],
  );
  const daily = useDailyTasks();
  const dailyLoaded = !daily.loading;
  const checkWordsCount = daily.counters[VOCAB_AI_COUNTER_KEY] ?? 0;
  const today = useMemo(() => {
    const day = dailyTaskLocalDate(new Date(api.now));
    const isToday = (iso: string | null) => Boolean(iso) && dailyTaskLocalDate(new Date(iso!)) === day;
    const share = (doneToday: number, dueNow: number, limit: number) => {
      const target = Math.min(limit, doneToday + dueNow);
      return { done: Math.min(doneToday, target), target, left: Math.max(0, target - doneToday) };
    };
    const redo = share(api.mistakes.filter((m) => isToday(m.redoLastAt)).length, api.dueRedo.length, REDO_DAILY_LIMIT);
    const cards = share(api.cards.filter((c) => isToday(c.lastReviewedAt)).length, api.dueCards.length, CARD_DAILY_LIMIT);
    const words = spelling ? share(spelling.doneToday, spelling.due, SPELLING_DAILY_LIMIT) : null;
    // Null until the diary has been read; if that fails the tile stays open, the others still count.
    const diarySentences =
      diary.state === "ready"
        ? share(diary.items.filter((m) => isToday(m.lastAt)).length, dueDiary.length, DIARY_MISTAKE_DAILY_LIMIT)
        : null;
    const diaryDone = diarySentences != null && diarySentences.left === 0;
    const redoDone = redo.left === 0;
    const cardsDone = cards.left === 0;
    // Spelling = today's words; on a day with none due, one Part 1 drill round instead.
    const drillDay = words != null && words.target === 0;
    const spellingDone = words != null && words.left === 0 && (!drillDay || drillDone);
    const checkWords = { done: Math.min(checkWordsCount, VOCAB_AI_DAILY_TARGET), target: VOCAB_AI_DAILY_TARGET };
    const checkWordsDone = checkWords.done >= checkWords.target;
    return {
      checkWords,
      checkWordsDone,
      redo,
      cards,
      words,
      redoDone,
      cardsDone,
      spellingDone,
      drillDay,
      diarySentences,
      diaryDone,
      count:
        Number(checkWordsDone) + Number(redoDone) + Number(cardsDone) + Number(spellingDone) + Number(diaryDone),
    };
  }, [api.now, api.mistakes, api.cards, api.dueRedo, api.dueCards, spelling, drillDone, checkWordsCount, diary.state, diary.items, dueDiary]);
  const todayCleared = api.state === "ready" && today.count === IELTS_MISTAKE_LOG_DAILY_TARGET;

  // Daily task "Mistake log" counts the tiles done: 0/5 → 5/5.
  const tilesReady = api.state === "ready" && spelling != null && dailyLoaded && diary.state !== "loading";
  useEffect(() => {
    if (tilesReady && today.count > 0) syncMistakeLogDailyTask(today.count);
  }, [tilesReady, today.count]);

  // "Speaking: say it again" is a daily task of its own, ticked when today's share is said.
  const say = useMemo(() => speakingRedoShare(speaking.items, api.now), [speaking.items, api.now]);
  const sayDone = speaking.state === "ready" && say.queue.length === 0;
  useEffect(() => {
    if (sayDone) markDailyTask(SPEAKING_REDO_DAILY_TASK_ID);
  }, [sayDone]);
  // Opened from that task (?say=1): straight to the first sentence, once.
  const sayOpenedRef = useRef(false);
  useEffect(() => {
    if (sayOpenedRef.current || speaking.state !== "ready") return;
    sayOpenedRef.current = true;
    if (say.queue.length && new URLSearchParams(window.location.search).get("say") === "1") {
      setSession({ kind: "speaking", items: say.queue, doneBefore: say.done });
    }
  }, [speaking.state, say]);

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

  const empty = api.mistakes.length === 0 && api.cards.length === 0 && diary.items.length === 0 && speaking.items.length === 0;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-rose-500 to-rose-600 text-white shadow-md shadow-rose-500/25">
            <NotebookPen className="h-4 w-4" aria-hidden />
          </span>
          <div>
            <h1 className="flex items-center gap-2 text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-lg">
              {t("pageTitle")}
              {!empty ? (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
                    todayCleared
                      ? "bg-emerald-500 text-white"
                      : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                  }`}
                >
                  {todayCleared ? <Check className="h-3 w-3" strokeWidth={3} aria-hidden /> : null}
                  {todayCleared ? t("tileDone") : `${today.count}/${IELTS_MISTAKE_LOG_DAILY_TARGET}`}
                </span>
              ) : null}
            </h1>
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
          <section
            className={`flex flex-wrap items-center gap-3 rounded-2xl border p-4 ${
              sayDone
                ? "border-emerald-300 bg-emerald-50/60 dark:border-emerald-500/40 dark:bg-emerald-500/5"
                : "border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900"
            }`}
          >
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                sayDone ? "bg-emerald-500 text-white" : "bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300"
              }`}
            >
              {sayDone ? <Check className="h-4 w-4" strokeWidth={3} aria-hidden /> : <Mic className="h-4 w-4" aria-hidden />}
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">
                {t("sayTitle")}
                {say.target > 0 ? (
                  <span className="ml-2 font-bold tabular-nums">
                    {say.done}/{say.target} <span className="font-medium text-zinc-500">{t("sayUnit")}</span>
                  </span>
                ) : null}
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {t(speaking.state === "failed" ? "sayLoadFailed" : sayDone && say.target === 0 ? "sayNothing" : "sayBody")}
              </p>
            </div>
            <button
              type="button"
              className={sayDone ? btnSecondary : btnPrimary}
              disabled={say.queue.length === 0}
              onClick={() => setSession({ kind: "speaking", items: say.queue, doneBefore: say.done })}
            >
              {speaking.state === "loading" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
              {sayDone ? t("tileDone") : t("practise")}
            </button>
          </section>

          {/* Today */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <TodayTile
              icon={<PenLine className="h-4 w-4" aria-hidden />}
              tone="bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300"
              title={t("tileCheckWordsTitle")}
              done={dailyLoaded ? today.checkWords.done : null}
              target={today.checkWords.target}
              unit={t("tileCheckWordsUnit")}
              complete={today.checkWordsDone}
              action={t("start")}
              onStart={requestOpenVocabGatePopup}
            />
            <TodayTile
              icon={<RotateCcw className="h-4 w-4" aria-hidden />}
              tone="bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
              title={t("tileRedoTitle")}
              done={today.redo.done}
              target={today.redo.target}
              unit={t("tileRedoUnit")}
              complete={today.redoDone}
              action={t("start")}
              onStart={() => setSession({ kind: "redo", items: api.dueRedo.slice(0, today.redo.left) })}
            />
            <TodayTile
              icon={<Layers className="h-4 w-4" aria-hidden />}
              tone="bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300"
              title={t("tileCardsTitle")}
              done={today.cards.done}
              target={today.cards.target}
              unit={t("tileCardsUnit")}
              complete={today.cardsDone}
              action={t("reviewNow")}
              busy={refining ? t("tidyingCards") : false}
              onStart={() => setSession({ kind: "cards" })}
            />
            <TodayTile
              icon={<SpellCheck className="h-4 w-4" aria-hidden />}
              tone="bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
              title={t("tileSpellingTitle")}
              done={today.drillDay ? Number(drillDone) : (today.words?.done ?? null)}
              target={today.drillDay ? 1 : (today.words?.target ?? null)}
              unit={today.drillDay ? t("spellingModeDrill") : t("tileSpellingUnit")}
              complete={today.spellingDone}
              action={today.drillDay ? t("spellingModeDrill") : t("practise")}
              onStart={() => setSession({ kind: "spelling" })}
            />
            <TodayTile
              icon={<BookHeart className="h-4 w-4" aria-hidden />}
              tone="bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200"
              title={t("tileDiaryTitle")}
              done={today.diarySentences?.done ?? null}
              target={today.diarySentences?.target ?? null}
              unit={t("tileDiaryUnit")}
              complete={today.diaryDone}
              action={t("practise")}
              busy={diary.state === "loading" ? t("tileDiaryScanning") : false}
              onStart={() =>
                setSession({
                  kind: "diary",
                  items: dueDiary.slice(0, today.diarySentences?.left ?? 0),
                  doneBefore: today.diarySentences?.done ?? 0,
                })
              }
            />
          </div>

          <DiaryMistakeList items={diary.items} now={api.now} onDismiss={diary.dismiss} />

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
          cards={api.dueCards.slice(0, today.cards.left)}
          allCards={api.cards.filter(isParaphraseCard)}
          onCardsUpdated={api.mergeCards}
          onReview={(id, review) => api.patchCard(id, { review })}
          onEdit={(id, patch) => api.patchCard(id, patch)}
          onDelete={(id) => api.removeCard(id)}
          onClose={closeSession}
        />
      ) : null}
      {session?.kind === "spelling" ? (
        <SpellingSession
          mode={today.drillDay ? "drill" : "words"}
          wordsLeft={today.words?.left ?? 0}
          onDrillDone={() => {
            markPart1DrillDoneToday();
            setDrillDone(true);
          }}
          onClose={closeSession}
        />
      ) : null}
      {session?.kind === "diary" ? (
        <DiaryMistakeSession
          items={session.items}
          doneBefore={session.doneBefore}
          onRecord={diary.record}
          onJudge={diary.judge}
          onClose={closeSession}
        />
      ) : null}
      {session?.kind === "speaking" ? (
        <SpeakingMistakeSession
          items={session.items}
          doneBefore={session.doneBefore}
          onSay={speaking.say}
          onGiveUp={speaking.giveUp}
          onDismiss={speaking.dismiss}
          onClose={closeSession}
        />
      ) : null}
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
