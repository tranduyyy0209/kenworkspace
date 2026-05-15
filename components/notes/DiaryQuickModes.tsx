"use client";

import { List, Minus } from "lucide-react";
import type { DiaryMoodId } from "@/lib/diary-mood";
import { DIARY_MOODS } from "@/lib/diary-mood";
import type { DiaryQuickModeId } from "@/lib/diary-templates";
import type { TranslationKey } from "@/lib/i18n";

type Props = {
  t: (key: TranslationKey) => string;
  onQuickMode: (mode: DiaryQuickModeId, moodId?: DiaryMoodId) => void;
  disabled?: boolean;
  usedQuickModes?: ReadonlySet<DiaryQuickModeId>;
  inline?: boolean;
};

export function DiaryQuickModes({
  t,
  onQuickMode,
  disabled,
  usedQuickModes,
  inline,
}: Props) {
  const used = usedQuickModes ?? new Set<DiaryQuickModeId>();
  const bulletsUsed = used.has("bullets");
  const onelineUsed = used.has("oneline");
  const moodUsed = used.has("mood");

  const showBullets = !onelineUsed;
  const showOneline = !bulletsUsed;
  const showMood = !moodUsed;
  const showStructDivider = showMood && (showBullets || showOneline);

  const btn =
    "inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800";

  if (inline) {
    if (!showBullets && !showOneline && !showMood) {
      return null;
    }

    return (
      <div className="flex flex-wrap items-center gap-1">
        {showBullets ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onQuickMode("bullets")}
            className={btn}
            title={t("notesDiaryModeBullets")}
          >
            <List className="h-3 w-3" aria-hidden />
            <span className="sr-only sm:not-sr-only sm:inline">
              {t("notesDiaryModeBullets")}
            </span>
          </button>
        ) : null}
        {showOneline ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onQuickMode("oneline")}
            className={btn}
            title={t("notesDiaryModeOneLine")}
          >
            <Minus className="h-3 w-3" aria-hidden />
            <span className="sr-only sm:not-sr-only sm:inline">
              {t("notesDiaryModeOneLine")}
            </span>
          </button>
        ) : null}
        {showStructDivider ? (
          <span
            className="mx-0.5 h-4 w-px bg-zinc-200 dark:bg-zinc-700"
            aria-hidden
          />
        ) : null}
        {showMood
          ? DIARY_MOODS.map((m) => (
              <button
                key={m.id}
                type="button"
                disabled={disabled}
                title={t("notesDiaryModeMood")}
                onClick={() => onQuickMode("mood", m.id)}
                className="rounded-md px-1 py-0.5 text-base leading-none hover:bg-amber-50 disabled:opacity-50 dark:hover:bg-amber-950/40"
              >
                {m.emoji}
              </button>
            ))
          : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
        {t("notesDiaryQuickModes")}
      </p>
      {(showBullets || showOneline) && (
        <div className="flex flex-wrap gap-1.5">
          {showBullets ? (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onQuickMode("bullets")}
              className={btn}
            >
              <List className="h-3.5 w-3.5" aria-hidden />
              {t("notesDiaryModeBullets")}
            </button>
          ) : null}
          {showOneline ? (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onQuickMode("oneline")}
              className={btn}
            >
              <Minus className="h-3.5 w-3.5" aria-hidden />
              {t("notesDiaryModeOneLine")}
            </button>
          ) : null}
        </div>
      )}
      {showMood ? (
        <div className="flex flex-wrap items-center gap-1">
          {DIARY_MOODS.map((m) => (
            <button
              key={m.id}
              type="button"
              disabled={disabled}
              title={m.id}
              onClick={() => onQuickMode("mood", m.id)}
              className="rounded-lg px-1.5 py-1 text-lg leading-none hover:bg-amber-50 disabled:opacity-50 dark:hover:bg-amber-950/40"
            >
              {m.emoji}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
