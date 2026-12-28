"use client";

import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { Flame, Sparkles, TrendingUp } from "lucide-react";
import { DiaryQuickModes } from "@/components/notes/DiaryQuickModes";
import { DiaryCustomPromptPanel } from "@/components/notes/DiaryCustomPromptPanel";
import type { CustomDiaryPrompt } from "@/lib/diary-custom-prompt";
import type { DiaryMoodId } from "@/lib/diary-mood";
import {
  DIARY_MOOD_EMOJI,
  diaryMoodEmojiClass,
  getDiaryMoodsLastDays,
} from "@/lib/diary-mood";
import {
  DIARY_WORD_BONUS,
  DIARY_WORD_GOAL,
  type WeeklyDiaryStats,
  type YesterdayCompare,
} from "@/lib/diary-stats";
import type { DiaryQuickModeId } from "@/lib/diary-templates";
import type { TranslationKey } from "@/lib/i18n";

type Props = {
  streak: number;
  wroteToday: boolean;
  atRisk: boolean;
  wordCount: number;
  yesterdayCompare: YesterdayCompare | null;
  weekly: WeeklyDiaryStats;
  customPrompt: CustomDiaryPrompt | null;
  customPromptBusy: boolean;
  usedVocab: ReadonlySet<string>;
  onGenerateCustomPrompt: (topic: string) => void;
  onResetCustomPrompt: () => void;
  onToggleCustomPromptQuestion: (id: string) => void;
  onQuickMode: (mode: DiaryQuickModeId, moodId?: DiaryMoodId) => void;
  quickModeDisabled?: boolean;
  usedQuickModes?: ReadonlySet<DiaryQuickModeId>;
  compact?: boolean;
  /** Shown in place of the writing prompt and quick modes. */
  prompt?: ReactNode;
  /** Speak-to-text, spelling check, etc. — same row as prompt actions. */
  editorActions?: ReactNode;
  t: (key: TranslationKey) => string;
};

export function DiaryMotivationPanel({
  streak,
  wroteToday,
  atRisk,
  wordCount,
  yesterdayCompare,
  weekly,
  customPrompt,
  customPromptBusy,
  usedVocab,
  onGenerateCustomPrompt,
  onResetCustomPrompt,
  onToggleCustomPromptQuestion,
  onQuickMode,
  quickModeDisabled,
  usedQuickModes,
  compact = false,
  prompt,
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

  const customPromptPanel = (
    <DiaryCustomPromptPanel
      prompt={customPrompt}
      busy={customPromptBusy}
      usedVocab={usedVocab}
      onGenerate={onGenerateCustomPrompt}
      onReset={onResetCustomPrompt}
      onToggleQuestion={onToggleCustomPromptQuestion}
      compact={compact}
      t={t}
    />
  );

  const quickModeActions = (
    <div className="flex w-full min-w-0 flex-nowrap items-center gap-1 overflow-x-auto overscroll-x-contain [-webkit-overflow-scrolling:touch]">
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
        {prompt ?? (
          <div className="flex w-full flex-col gap-2">
            {customPromptPanel}
            {quickModeActions}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`flex flex-col gap-2 ${shell}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {metaRow}
      </div>
      <div className="flex w-full flex-col gap-2">
        {customPromptPanel}
        {quickModeActions}
      </div>
      {!goalMet ? (
        <p className="text-[10px] text-zinc-400 dark:text-zinc-500">
          {t("notesDiaryOneSentenceOk")}
        </p>
      ) : null}
    </div>
  );
}
