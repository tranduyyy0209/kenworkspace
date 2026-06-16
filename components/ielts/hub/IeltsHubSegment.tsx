"use client";

import type { ReactNode } from "react";
import type { IeltsHubSkill } from "@/lib/ielts-hub-types";
import { ieltsHubSkillTheme } from "@/lib/ielts-hub-skill-theme";

export function IeltsHubSegment({
  skill,
  active,
  onClick,
  children,
}: {
  skill: IeltsHubSkill;
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  const theme = ieltsHubSkillTheme(skill);

  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:text-sm ${
        active
          ? theme.segmentActive
          : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
      }`}
    >
      {children}
    </button>
  );
}
