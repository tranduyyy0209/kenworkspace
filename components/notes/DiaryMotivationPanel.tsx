"use client";

import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import {
  Flame,
  Lightbulb,
  RefreshCw,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { DiaryQuickModes } from "@/components/notes/DiaryQuickModes";
import type { DiaryContextTag } from "@/lib/diary-context";
import {
  DIARY_CONTEXT_TAGS,
  DIARY_CONTEXT_TAG_LABELS,
} from "@/lib/diary-context";
import type { DiaryMoodId } from "@/lib/diary-mood";
import {
  DIARY_MOOD_EMOJI,
  diaryMoodEmojiClass,
  getDiaryMoodsLastDays,
} from "@/lib/diary-mood";
import { DiaryCueCardPrompt } from "@/components/notes/DiaryCueCardPrompt";
import type { DiaryPrompt, DiaryPromptTier } from "@/lib/diary-prompts";
import { diaryPromptPlainText } from "@/lib/diary-cue-card-format";
import {
  DIARY_WORD_BONUS,
  DIARY_WORD_GOAL,
  type WeeklyDiaryStats,
  type YesterdayCompare,
} from "@/lib/diary-stats";
import type { DiaryQuickModeId } from "@/lib/diary-templates";
import { DIARY_TOOLBAR_BTN, DIARY_TOOLBAR_ICON_BTN } from "@/lib/diary-toolbar";
import type { TranslationKey } from "@/lib/i18n";

const TIER_STYLES: Record<DiaryPromptTier, string> = {
  easy: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-100",
  casual: "bg-sky-100 text-sky-900 dark:bg-sky-950/50 dark:text-sky-100",
  fun: "bg-violet-100 text-violet-900 dark:bg-violet-950/50 dark:text-violet-100",
  deep: "bg-zinc-200 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200",
  context:
    "bg-amber-200/90 text-amber-950 dark:bg-amber-900/50 dark:text-amber-50",
};

const TIER_I18N: Record<DiaryPromptTier, TranslationKey> = {
  easy: "notesDiaryTierEasy",
  casual: "notesDiaryTierCasual",
  fun: "notesDiaryTierFun",
  deep: "notesDiaryTierDeep",
  context: "notesDiaryTierContext",
};

type Props = {
  prompt: DiaryPrompt;
  streak: number;
  wroteToday: boolean;
  atRisk: boolean;
  wordCount: number;
  yesterdayCompare: YesterdayCompare | null;
  weekly: WeeklyDiaryStats;
  contextTag: DiaryContextTag | null;
  onSelectContextTag: (tag: DiaryContextTag) => void;
  onShufflePrompt: () => void;
  onUsePrompt: () => void;
  onQuickMode: (mode: DiaryQuickModeId, moodId?: DiaryMoodId) => void;
  quickModeDisabled?: boolean;
  usedQuickModes?: ReadonlySet<DiaryQuickModeId>;
  compact?: boolean;
  /** Speak-to-text, spelling check, etc. — same row as prompt actions. */
  editorActions?: ReactNode;
  t: (key: TranslationKey) => string;
};

export function DiaryMotivationPanel({
  prompt,
  streak,
  wroteToday,
  atRisk,
  wordCount,
  yesterdayCompare,
  weekly,
  contextTag,
  onSelectContextTag,
  onShufflePrompt,
  onUsePrompt,
  onQuickMode,
  quickModeDisabled,
  usedQuickModes,
  compact = false,
  editorActions,
  t,
}: Props) {
  const goalMet = wordCount >= DIARY_WORD_GOAL;
  const bonusMet = wordCount >= DIARY_WORD_BONUS;
  const progress = Math.min(
    100,
    Math.round((wordCount / DIARY_WORD_GOAL) * 100),
  );
  const [pulseWords, setPulseWords] = useState(false);
  const [celebrateGoal, setCelebrateGoal] = useState(false);
  const prevWordsRef = useRef(wordCount);
  const prevGoalRef = useRef(goalMet);
  const moodWeek = getDiaryMoodsLastDays(7);

  useEffect(() => {
    if (wordCount > prevWordsRef.current) {
      setPulseWords(true);
      const id = window.setTimeout(() => setPulseWords(false), 450);
      prevWordsRef.current = wordCount;
      return () => window.clearTimeout(id);
    }
    prevWordsRef.current = wordCount;
  }, [wordCount]);

  useEffect(() => {
    if (goalMet && !prevGoalRef.current) {
      setCelebrateGoal(true);
      const id = window.setTimeout(() => setCelebrateGoal(false), 1200);
      prevGoalRef.current = true;
      return () => window.clearTimeout(id);
    }
    prevGoalRef.current = goalMet;
  }, [goalMet]);

  const shell = `rounded-xl border border-amber-200/80 bg-gradient-to-br from-amber-50/90 to-white dark:border-amber-900/50 dark:from-amber-950/40 dark:to-zinc-950 ${
    compact ? "p-2" : "p-3"
  } ${celebrateGoal ? "ring-2 ring-emerald-400/60 ring-offset-1 dark:ring-offset-zinc-950" : ""}`;

  const weeklyShort = t("notesDiaryWeeklyRecap")
    .replace("{entries}", String(weekly.entryCount))
    .replace("{words}", String(weekly.totalWords));

  const streakChip =
    streak > 0 ? (
      <span
        className={`inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-px text-[10px] font-semibold ${
          atRisk
            ? "bg-orange-100 text-orange-900 dark:bg-orange-950/60 dark:text-orange-100"
            : "bg-amber-200/80 text-amber-950 dark:bg-amber-900/50 dark:text-amber-50"
        }`}
      >
        <Flame className="h-3 w-3" strokeWidth={2.25} aria-hidden />
        {atRisk
          ? t("notesDiaryStreakAtRisk").replace("{n}", String(streak))
          : t("notesDiaryStreakDays").replace("{n}", String(streak))}
      </span>
    ) : (
      <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-zinc-100 px-1.5 py-px text-[10px] text-zinc-500 dark:bg-zinc-800">
        <Flame className="h-3 w-3 opacity-50" aria-hidden />
        {t("notesDiaryStreakStart")}
      </span>
    );

  const wordProgress = (
    <div
      className={`flex shrink-0 items-center gap-1.5 ${compact ? "w-[5.5rem]" : "w-[6.5rem]"}`}
    >
      <div className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-zinc-200/80 dark:bg-zinc-800">
        <div
          className={`h-full rounded-full transition-all duration-500 ${
            bonusMet ? "bg-violet-500" : goalMet ? "bg-emerald-500" : "bg-amber-500"
          }`}
          style={{ width: `${bonusMet ? 100 : progress}%` }}
        />
      </div>
      <span
        className={`shrink-0 text-[10px] font-medium tabular-nums text-zinc-500 transition-transform dark:text-zinc-400 ${pulseWords ? "scale-110 font-bold text-amber-700 dark:text-amber-300" : ""}`}
      >
        {wordCount}/{DIARY_WORD_GOAL}
      </span>
    </div>
  );

  const moodDots = (
    <div
      className="inline-flex shrink-0 gap-px rounded border border-zinc-200/70 bg-zinc-100/90 p-px dark:border-zinc-600/70 dark:bg-zinc-800/90"
      title={t("notesDiaryMoodCalendar")}
      aria-label={t("notesDiaryMoodCalendar")}
    >
      {moodWeek.map(({ ymd, mood }) => (
        <span
          key={ymd}
          className={`flex h-4 w-4 items-center justify-center rounded-[3px] ${
            mood
              ? "bg-white dark:bg-zinc-700/80"
              : "text-zinc-300 dark:text-zinc-600"
          }`}
        >
          {mood ? (
            <span className={diaryMoodEmojiClass("sm")} aria-hidden>
              {DIARY_MOOD_EMOJI[mood]}
            </span>
          ) : (
            <span className="text-[8px] font-bold leading-none">·</span>
          )}
        </span>
      ))}
    </div>
  );

  const metaRow = (
    <>
      {streakChip}
      <span
        className={`shrink-0 rounded-full px-1.5 py-px text-[9px] font-bold uppercase ${TIER_STYLES[prompt.tier]}`}
      >
        {t(TIER_I18N[prompt.tier])}
      </span>
      {goalMet ? (
        <Sparkles
          className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
          aria-label={
            bonusMet ? t("notesDiaryBonusMet") : t("notesDiaryGoalMet")
          }
        />
      ) : wroteToday && wordCount > 0 && !compact ? (
        <span className="text-[10px] text-zinc-500">{t("notesDiaryWroteToday")}</span>
      ) : null}
      <span className="hidden min-w-0 max-w-[9rem] truncate text-[10px] text-zinc-500 sm:inline dark:text-zinc-400">
        {weeklyShort}
      </span>
      {yesterdayCompare?.moreThanYesterday ? (
        <span className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
          <TrendingUp className="h-3 w-3" aria-hidden />+
          {yesterdayCompare.delta}
        </span>
      ) : null}
      {moodDots}
      <div className="w-full shrink-0 sm:ml-auto sm:w-auto">{wordProgress}</div>
    </>
  );

  const tagRow = (
    <div className="flex flex-wrap gap-1">
      {DIARY_CONTEXT_TAGS.map((tag) => {
        const selected = contextTag === tag;
        const locked = contextTag != null && !selected;
        return (
          <button
            key={tag}
            type="button"
            disabled={locked}
            onClick={() => onSelectContextTag(tag)}
            className={`rounded-full px-1.5 py-px text-[10px] font-semibold transition ${
              selected
                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                : locked
                  ? "cursor-not-allowed bg-zinc-100/50 text-zinc-300 dark:bg-zinc-800/50 dark:text-zinc-600"
                  : "bg-zinc-100/80 text-zinc-500 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-400"
            }`}
          >
            {DIARY_CONTEXT_TAG_LABELS[tag]}
          </button>
        );
      })}
    </div>
  );

  const promptActions = (
    <div className="flex w-full min-w-0 flex-nowrap items-center gap-1 overflow-x-auto overscroll-x-contain [-webkit-overflow-scrolling:touch]">
      <button
        type="button"
        onClick={onUsePrompt}
        className={`${DIARY_TOOLBAR_BTN} bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900`}
        title={t("notesDiaryUsePrompt")}
      >
        {compact ? t("notesDiaryUsePromptShort") : t("notesDiaryUsePrompt")}
      </button>
      <button
        type="button"
        onClick={onShufflePrompt}
        className={`${DIARY_TOOLBAR_ICON_BTN} border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200`}
        title={t("notesDiaryAnotherPrompt")}
      >
        <RefreshCw className="h-3.5 w-3.5" aria-hidden />
        <span className="sr-only">{t("notesDiaryAnotherPrompt")}</span>
      </button>
      <DiaryQuickModes
        t={t}
        onQuickMode={onQuickMode}
        disabled={quickModeDisabled}
        usedQuickModes={usedQuickModes}
        inline
      />
      {editorActions}
    </div>
  );

  if (compact) {
    return (
      <div className={`flex flex-col gap-1.5 ${shell}`}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {metaRow}
        </div>
        {tagRow}
        <div className="flex w-full flex-col gap-2">
          <div className="flex w-full gap-1.5">
            <Lightbulb
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
              aria-hidden
            />
            {prompt.cam ? (
              <DiaryCueCardPrompt prompt={prompt} className="min-w-0 flex-1" />
            ) : (
              <p className="min-w-0 flex-1 whitespace-pre-wrap text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
                {diaryPromptPlainText(prompt)}
              </p>
            )}
          </div>
          {promptActions}
        </div>
      </div>
    );
  }

  return (
    <div className={`flex flex-col gap-2 ${shell}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {metaRow}
      </div>
      {tagRow}
      <div className="flex w-full flex-col gap-2">
        <div className="w-full min-w-0">
          <div className="flex gap-1.5">
            <Lightbulb
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
              aria-hidden
            />
            {prompt.cam ? (
              <DiaryCueCardPrompt
                prompt={prompt}
                className="min-w-0 flex-1 font-medium"
              />
            ) : (
              <p className="min-w-0 flex-1 whitespace-pre-wrap text-sm font-medium leading-relaxed text-zinc-900 dark:text-zinc-100">
                {diaryPromptPlainText(prompt)}
              </p>
            )}
          </div>
          {prompt.hint ? (
            <p className="mt-1.5 text-xs leading-snug text-zinc-500 dark:text-zinc-400">
              {prompt.hint}
            </p>
          ) : null}
        </div>
        {promptActions}
      </div>
      {!goalMet ? (
        <p className="text-[10px] text-zinc-400 dark:text-zinc-500">
          {t("notesDiaryOneSentenceOk")}
        </p>
      ) : null}
    </div>
  );
}
