"use client";

import type { ReactNode } from "react";
import type { IeltsHubSkill } from "@/lib/ielts-hub-types";
import { ieltsHubSkillTheme } from "@/lib/ielts-hub-skill-theme";

export function IeltsHubFilterLabel({
  skill,
  children,
}: {
  skill: IeltsHubSkill;
  children: ReactNode;
}) {
  const theme = ieltsHubSkillTheme(skill);
  return (
    <span
      className={`text-[11px] font-bold uppercase tracking-wide ${theme.filterLabel}`}
    >
      {children}
    </span>
  );
}

export function IeltsHubFilterPanel({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-zinc-200/80 bg-white/80 p-2.5 shadow-sm dark:border-zinc-700 dark:bg-zinc-900/60">
      {children}
    </div>
  );
}

export function IeltsHubSegmentRow({ children }: { children: ReactNode }) {
  return (
    <div className="inline-flex w-full flex-wrap gap-1 rounded-xl bg-zinc-100/90 p-1 dark:bg-zinc-800/80 sm:w-auto">
      {children}
    </div>
  );
}

export function IeltsHubFilterHint({ children }: { children: ReactNode }) {
  return (
    <p className="px-1 text-[11px] text-zinc-500 dark:text-zinc-400">{children}</p>
  );
}

export function IeltsHubFilterGroup({
  label,
  hint,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5 px-1">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        {label}
        {hint}
      </div>
      {children}
    </div>
  );
}
