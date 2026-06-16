"use client";

import type { ReactNode } from "react";
import type { IeltsHubSkill } from "@/lib/ielts-hub-types";
import { ieltsHubSkillTheme } from "@/lib/ielts-hub-skill-theme";
import { Sparkles } from "lucide-react";

export function IeltsHubCustomTopicsSection({
  skill,
  title,
  hint,
  action,
  children,
}: {
  skill: IeltsHubSkill;
  title: string;
  hint: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const theme = ieltsHubSkillTheme(skill);

  return (
    <section className="relative overflow-hidden rounded-xl border border-zinc-200/80 bg-white p-4 shadow-sm dark:border-zinc-700 dark:bg-zinc-900/60 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-white shadow-sm ${theme.iconBadge}`}
          >
            <Sparkles className="h-4 w-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              {title}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">{hint}</p>
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
