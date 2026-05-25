"use client";

import { DiaryMoodBoard } from "@/components/notes/DiaryMoodBoard";
import type { DiaryMoodId } from "@/lib/diary-mood";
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
}: Props) {
  if (usedQuickModes?.has("mood")) return null;

  return (
    <DiaryMoodBoard
      t={t}
      disabled={disabled}
      onPick={(moodId) => onQuickMode("mood", moodId)}
    />
  );
}
