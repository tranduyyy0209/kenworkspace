"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BookHeart, BookOpenCheck, Check, Layers, Loader2, Mic, NotebookPen, PenLine, Plus, RotateCcw, SpellCheck } from "lucide-react";
import { toast } from "react-toastify";
import { authFetch, useAuthModal } from "@/lib/auth-context";
import { PART1_ROUND_SIZE, SPELLING_DAILY_LIMIT, SPELLING_DAY_DONE } from "@/lib/ielts-mistakes/spelling";
import {
  DIARY_MISTAKE_DAILY_LIMIT,
  WRITING_MISTAKE_DAILY_LIMIT,
  orderDueDiaryMistakes,
  type DiaryMistake,
} from "@/lib/diary-mistakes/shared";
import { speakingRedoShare, type SpeakingMistake } from "@/lib/speaking-mistakes/shared";
import { REDO_DAILY_LIMIT, CARD_DAILY_LIMIT, REDO_DONE_STAGE } from "@/lib/ielts-mistakes/schedule";
import type { IeltsMistake, IeltsParaphraseCard } from "@/lib/ielts-mistakes/types";
import { isParaphraseCard, useIeltsMistakes } from "@/components/ielts/mistakes/use-ielts-mistakes";
import { useDiaryMistakes } from "@/components/ielts/mistakes/use-diary-mistakes";
import { useSpeakingMistakes } from "@/components/ielts/mistakes/use-speaking-mistakes";
import { SpeakingMistakeSession } from "@/components/ielts/mistakes/SpeakingMistakeSession";
import { DiaryMistakeList } from "@/components/ielts/mistakes/DiaryMistakeList";
import { DiaryMistakeSession } from "@/components/ielts/mistakes/DiaryMistakeSession";
import { NOTHING_BEFORE, dayResults, type DayResults } from "@/components/ielts/mistakes/day-results";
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
import { IELTS_MISTAKE_LOG_DAILY_TARGET, syncMistakeLogDailyTask } from "@/lib/daily-ielts-mistake-log-task";
import { VOCAB_AI_COUNTER_KEY, VOCAB_AI_DAILY_TARGET } from "@/lib/vocab-ai-daily";
import { requestOpenVocabGatePopup } from "@/lib/vocab-gate-open";
import { useDailyTasks } from "@/components/daily-tasks/daily-tasks-context";

type Session =
  | { kind: "redo"; items: IeltsMistake[]; before: DayResults<IeltsMistake> }
  | { kind: "cards"; items: IeltsParaphraseCard[]; before: DayResults<IeltsParaphraseCard> }
  | { kind: "spelling" }
  | { kind: "diary"; items: DiaryMistake[]; before: DayResults<DiaryMistake> }
  | { kind: "speaking"; items: SpeakingMistake[]; before: DayResults<SpeakingMistake> }
  | { kind: "add" }
  | { kind: "edit"; mistake: IeltsMistake }
  | null;

type ListTab = "diary" | "all" | "rules" | "cards";

/** One thing to practise today. The whole tile is the button; green and locked once today's share is done. */
function TodayTile({
  icon,
  title,
  done,
  target,
  unit,
  onStart,
  tone,
  busy = false,
  failed = false,
  complete: shareDone,
}: {
  icon: ReactNode;
  title: string;
  /** Done today, out of today's share (`target`); null while loading. */
  done: number | null;
  target: number | null;
  unit: string;
  onStart: () => void;
  tone: string;
  /** Shown instead of the count while the tile is not ready yet. */
  busy?: string | false;
  /** Shown instead of the count when it could not be loaded. */
  failed?: string | false;
  complete: boolean;
}) {
  const { t } = useMistakesT();
  const loading = done == null || target == null;
  // Nothing due today counts as done.
  const nothing = target === 0;
  const complete = shareDone;
  const pct = loading || target === 0 ? 0 : Math.min(100, (done / target) * 100);
  return (
    <button
      type="button"
      onClick={onStart}
      disabled={shareDone || loading || Boolean(busy) || Boolean(failed)}
      title={failed || title}
      className={`relative flex min-w-0 cursor-pointer items-center gap-2.5 overflow-hidden rounded-xl border p-3 text-left transition disabled:cursor-default ${
        complete
          ? "border-transparent bg-zinc-100/70 dark:bg-zinc-800/40"
          : "border-zinc-200 bg-white enabled:hover:border-rose-300 enabled:hover:shadow-sm dark:border-zinc-700 dark:bg-zinc-900 dark:enabled:hover:border-rose-500/50"
      }`}
    >
      <span
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
          complete ? "bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400" : tone
        }`}
      >
        {complete ? <Check className="h-4 w-4" strokeWidth={3} aria-hidden /> : icon}
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={`block truncate text-sm font-semibold ${
            complete ? "text-zinc-500 dark:text-zinc-400" : "text-zinc-800 dark:text-zinc-100"
          }`}
        >
          {title}
        </span>
        <span className="block truncate text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
          {failed ||
            busy ||
            (nothing ? t("tileEmpty") : complete ? t("tileDone") : loading ? "–" : `${Math.min(done, target)}/${target} ${unit}`)}
        </span>
      </span>
      {pct > 0 && !complete ? (
        <span className="absolute inset-x-0 bottom-0 h-0.5 bg-rose-500" style={{ width: `${pct}%` }} aria-hidden />
      ) : null}
    </button>
  );
}

/** Today's share: what is due now plus what was already done today, up to the daily limit. */
function shareOf(doneToday: number, dueNow: number, limit: number) {
  const target = Math.min(limit, doneToday + dueNow);
  return { done: Math.min(doneToday, target), target, left: Math.max(0, target - doneToday) };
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
  const [tab, setTab] = useState<ListTab | null>(null);
  const [filter, setFilter] = useState<MistakeFilter>({ skill: "all", category: "all", query: "" });

  // Spelling words due today (seeded from the log and Listening near-misses).
  const [spelling, setSpelling] = useState<{ due: number; doneToday: number } | null>(null);
  // The day's Spelling progress, saved on the server; here it only goes up within a day.
  const [spellingSaved, setSpellingSaved] = useState({ date: "", n: 0, right: 0 });
  const raiseSpelling = useCallback((date: string, n: number, right: number) => {
    setSpellingSaved((p) =>
      p.date === date ? { date, n: Math.max(p.n, n), right: Math.max(p.right, right) } : { date, n, right },
    );
  }, []);
  /** `right`: round questions right so far today. */
  const saveSpelling = (n: number, right = 0) => {
    const date = dailyTaskLocalDate();
    raiseSpelling(date, n, right);
    void authFetch("/api/ielts-mistakes/spelling", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ progress: n, right, date }),
      keepalive: true,
    }).catch(() => undefined);
  };
  const spellingSeedKey = api.state === "ready" ? api.mistakes.length : -1;
  useEffect(() => {
    if (spellingSeedKey < 0 || session?.kind === "spelling") return;
    let cancelled = false;
    const since = new Date();
    since.setHours(0, 0, 0, 0);
    const date = dailyTaskLocalDate();
    void authFetch(`/api/ielts-mistakes/spelling?count=1&since=${encodeURIComponent(since.toISOString())}&date=${date}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { due?: number; doneToday?: number; progress?: number; right?: number } | null) => {
        if (cancelled || typeof data?.due !== "number") return;
        raiseSpelling(date, data.progress ?? 0, data.right ?? 0);
        setSpelling({ due: data.due, doneToday: data.doneToday ?? 0 });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [spellingSeedKey, session?.kind, raiseSpelling]);

  const stats = useMemo(() => {
    const redoable = api.mistakes.filter((m) => m.redoDueAt || m.redoStage >= REDO_DONE_STAGE);
    const done = api.mistakes.filter((m) => m.redoStage >= REDO_DONE_STAGE).length;
    return { redoable: redoable.length, done };
  }, [api.mistakes]);

  // Today's share of each tile: what is due now plus what was already done
  // today, up to the daily limit. Done = that share answered; nothing more today.
  // Check words (write a sentence with the day's words) counts on the daily-task counter.
  // The same list holds the Writing mistakes, which have a row of their own.
  const diaryItems = useMemo(() => diary.items.filter((m) => m.source === "diary"), [diary.items]);
  const writingItems = useMemo(() => diary.items.filter((m) => m.source === "writing"), [diary.items]);
  const [dueDiary, dueWriting] = useMemo(
    () =>
      [diaryItems, writingItems].map((list) => orderDueDiaryMistakes(list, api.now)),
    [diaryItems, writingItems, api.now],
  );
  const writing = useMemo(() => {
    const day = dailyTaskLocalDate(new Date(api.now));
    const doneToday = writingItems.filter((m) => m.lastAt && dailyTaskLocalDate(new Date(m.lastAt)) === day).length;
    return shareOf(doneToday, dueWriting.length, WRITING_MISTAKE_DAILY_LIMIT);
  }, [writingItems, dueWriting, api.now]);
  const daily = useDailyTasks();
  const dailyLoaded = !daily.loading;
  const checkWordsCount = daily.counters[VOCAB_AI_COUNTER_KEY] ?? 0;
  const say = useMemo(() => speakingRedoShare(speaking.items, api.now), [speaking.items, api.now]);
  const sayDone = speaking.state === "ready" && say.queue.length === 0;
  const writingDone = diary.state === "ready" && writing.left === 0;
  const today = useMemo(() => {
    const day = dailyTaskLocalDate(new Date(api.now));
    const isToday = (iso: string | null) => Boolean(iso) && dailyTaskLocalDate(new Date(iso!)) === day;
    const share = shareOf;
    const redo = share(api.mistakes.filter((m) => isToday(m.redoLastAt)).length, api.dueRedo.length, REDO_DAILY_LIMIT);
    const cards = share(api.cards.filter((c) => isToday(c.lastReviewedAt)).length, api.dueCards.length, CARD_DAILY_LIMIT);
    const words = spelling ? share(spelling.doneToday, spelling.due, SPELLING_DAILY_LIMIT) : null;
    // Null until the diary has been read; if that fails the tile stays open, the others still count.
    const diarySentences =
      diary.state === "ready"
        ? share(diaryItems.filter((m) => isToday(m.lastAt)).length, dueDiary.length, DIARY_MISTAKE_DAILY_LIMIT)
        : null;
    const diaryDone = diarySentences != null && diarySentences.left === 0;
    const redoDone = redo.left === 0;
    const cardsDone = cards.left === 0;
    // Spelling = the Part 1 round, then the own words due.
    const saved = spellingSaved.date === day ? spellingSaved.n : 0;
    const spellingRight = spellingSaved.date === day ? spellingSaved.right : 0;
    const spellingRound = Math.min(saved, PART1_ROUND_SIZE);
    const spellingDone =
      words != null && (saved >= SPELLING_DAY_DONE || (spellingRound === PART1_ROUND_SIZE && words.left === 0));
    const checkWords = { done: Math.min(checkWordsCount, VOCAB_AI_DAILY_TARGET), target: VOCAB_AI_DAILY_TARGET };
    const checkWordsDone = checkWords.done >= checkWords.target;
    // A part with nothing due today counts as done.
    const count = [sayDone, writingDone, checkWordsDone, redoDone, cardsDone, spellingDone, diaryDone].filter(Boolean).length;
    return {
      checkWords,
      checkWordsDone,
      redo,
      cards,
      words,
      redoDone,
      cardsDone,
      spellingDone,
      spellingRound,
      spellingRight,
      diarySentences,
      diaryDone,
      count,
    };
  }, [api.now, api.mistakes, api.cards, api.dueRedo, api.dueCards, spelling, spellingSaved, checkWordsCount, diary.state, diaryItems, dueDiary, sayDone, writingDone]);
  const todayCleared = api.state === "ready" && today.count === IELTS_MISTAKE_LOG_DAILY_TARGET;

  // Daily task "Mistake log" counts the tiles done: 0/7 → 7/7.
  const tilesReady = api.state === "ready" && spelling != null && dailyLoaded && diary.state !== "loading" && speaking.state !== "loading";
  useEffect(() => {
    if (tilesReady && today.count > 0) syncMistakeLogDailyTask(today.count);
  }, [tilesReady, today.count]);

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

  const paraphraseCards = api.cards.filter(isParaphraseCard);
  const tabs: { id: ListTab; label: string; n?: number }[] = [
    ...(diary.items.length ? [{ id: "diary" as const, label: t("diaryListTitle"), n: diary.items.length }] : []),
    { id: "all", label: t("listTitle"), n: api.mistakes.length },
    { id: "rules", label: t("rulesTitle") },
    { id: "cards", label: t("cardsTitle"), n: paraphraseCards.length },
  ];
  // Until a tab is picked: the diary list, once it is known whether there is one.
  const activeTab = tabs.some((x) => x.id === tab) ? tab : diary.state === "loading" ? "diary" : tabs[0].id;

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
          {!empty ? <ImportButton compact onDone={() => void api.reload()} /> : null}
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
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4 2xl:grid-cols-7">
            <TodayTile
              icon={<Mic className="h-4 w-4" aria-hidden />}
              tone="bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300"
              title="Speaking"
              done={speaking.state === "ready" ? say.done : null}
              target={speaking.state === "ready" ? say.target : null}
              unit={t("tileDiaryUnit")}
              complete={sayDone}
              failed={speaking.state === "failed" ? t("sayLoadFailed") : false}
              onStart={() =>
                setSession({
                  kind: "speaking",
                  items: say.queue,
                  before: dayResults(speaking.items, api.now, (m) => m.lastAt, (m) => m.streak > 0),
                })
              }
            />
            <TodayTile
              icon={<PenLine className="h-4 w-4" aria-hidden />}
              tone="bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
              title={t("writingSource")}
              done={diary.state === "ready" ? writing.done : null}
              target={diary.state === "ready" ? writing.target : null}
              unit={t("tileDiaryUnit")}
              complete={writingDone}
              onStart={() =>
                setSession({
                  kind: "diary",
                  items: dueWriting.slice(0, writing.left),
                  before: dayResults(writingItems, api.now, (m) => m.lastAt, (m) => m.streak > 0),
                })
              }
            />
            <TodayTile
              icon={<BookOpenCheck className="h-4 w-4" aria-hidden />}
              tone="bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300"
              title={t("tileCheckWordsTitle")}
              done={dailyLoaded ? today.checkWords.done : null}
              target={today.checkWords.target}
              unit={t("tileCheckWordsUnit")}
              complete={today.checkWordsDone}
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
              onStart={() =>
                setSession({
                  kind: "redo",
                  items: api.dueRedo.slice(0, today.redo.left),
                  before: dayResults(api.mistakes, api.now, (m) => m.redoLastAt, (m) => m.redoLastCorrect === true),
                })
              }
            />
            <TodayTile
              icon={<Layers className="h-4 w-4" aria-hidden />}
              tone="bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300"
              title={t("tileCardsTitle")}
              done={today.cards.done}
              target={today.cards.target}
              unit={t("tileCardsUnit")}
              complete={today.cardsDone}
              busy={refining ? t("tidyingCards") : false}
              onStart={() =>
                setSession({
                  kind: "cards",
                  items: api.dueCards.slice(0, today.cards.left),
                  // A card answered wrong goes back to box 0.
                  before: dayResults(api.cards, api.now, (c) => c.lastReviewedAt, (c) => c.box > 0),
                })
              }
            />
            <TodayTile
              icon={<SpellCheck className="h-4 w-4" aria-hidden />}
              tone="bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
              title={t("tileSpellingTitle")}
              done={today.words ? today.words.done + today.spellingRound : null}
              target={today.words ? today.words.target + PART1_ROUND_SIZE : null}
              unit={t("tileSpellingUnit")}
              complete={today.spellingDone}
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
              busy={diary.state === "loading" ? t("tileDiaryScanning") : false}
              onStart={() =>
                setSession({
                  kind: "diary",
                  items: dueDiary.slice(0, today.diarySentences?.left ?? 0),
                  before: dayResults(diaryItems, api.now, (m) => m.lastAt, (m) => m.streak > 0),
                })
              }
            />
          </div>

          <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900">
            <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-zinc-100 px-2 dark:border-zinc-800">
              {tabs.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === x.id}
                  onClick={() => setTab(x.id)}
                  className={`-mb-px shrink-0 cursor-pointer border-b-2 px-3 py-3 text-sm font-semibold transition ${
                    activeTab === x.id
                      ? "border-rose-500 text-zinc-900 dark:text-zinc-50"
                      : "border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
                  }`}
                >
                  {x.label}
                  {x.n != null ? <span className="ml-1.5 font-normal tabular-nums text-zinc-400">{x.n}</span> : null}
                </button>
              ))}
            </div>
            {activeTab === "diary" ? (
              <DiaryMistakeList items={diary.items} now={api.now} onDismiss={diary.dismiss} />
            ) : activeTab === "all" ? (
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
                onRedo={(m) => setSession({ kind: "redo", items: [m], before: NOTHING_BEFORE })}
              />
            ) : activeTab === "rules" ? (
              <MistakeRules
                mistakes={api.mistakes}
                now={api.now}
                onPickRule={(id) => {
                  setFilter({ skill: "all", category: id, query: "" });
                  setTab("all");
                }}
              />
            ) : (
              <CardList
                cards={paraphraseCards}
                now={api.now}
                onAdd={(v) => api.addCard({ ...v, context: t("ownCardContext") })}
                onEdit={(id, v) => api.patchCard(id, v)}
                onDelete={(id) => api.removeCard(id)}
              />
            )}
          </section>
        </>
      )}

      {session?.kind === "redo" ? (
        <RedoSession items={session.items} before={session.before} onRecord={api.recordRedo} onClose={closeSession} />
      ) : null}
      {session?.kind === "cards" ? (
        <CardSession
          cards={session.items}
          before={session.before}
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
          answered={today.spellingRound}
          rightBefore={today.spellingRight}
          wordsLeft={today.words?.left ?? 0}
          onAnswered={(n, right) =>
            saveSpelling(n === PART1_ROUND_SIZE && !today.words?.left ? SPELLING_DAY_DONE : n, right)
          }
          onWordsDone={() => saveSpelling(SPELLING_DAY_DONE)}
          onClose={closeSession}
        />
      ) : null}
      {session?.kind === "diary" ? (
        <DiaryMistakeSession
          items={session.items}
          before={session.before}
          onRecord={diary.record}
          onJudge={diary.judge}
          onClose={closeSession}
        />
      ) : null}
      {session?.kind === "speaking" ? (
        <SpeakingMistakeSession
          items={session.items}
          before={session.before}
          onSay={speaking.say}
          onGiveUp={speaking.giveUp}
          onConfirmRight={speaking.confirmRight}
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
