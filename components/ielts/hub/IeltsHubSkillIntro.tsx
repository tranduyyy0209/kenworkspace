"use client";

import type { ReactNode } from "react";
import type { IeltsHubSkill } from "@/lib/ielts-hub-types";
import { ieltsHubSkillTheme } from "@/lib/ielts-hub-skill-theme";

export function IeltsHubSkillIntro({
  skill,
  title,
  description,
  children,
}: {
  skill: IeltsHubSkill;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  const theme = ieltsHubSkillTheme(skill);
  const Icon = theme.icon;

  return (
    <section
      className={`relative overflow-hidden rounded-xl border bg-gradient-to-br p-4 shadow-sm sm:p-5 ${theme.heroBorder} ${theme.hero}`}
    >
      <div
        className={`pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full blur-2xl ${theme.heroBlur}`}
        aria-hidden
      />
      <div className="relative flex flex-col gap-4">
        <div className="flex items-start gap-2.5">
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-md ${theme.iconBadge} ${theme.iconShadow}`}
          >
            <Icon className="h-4 w-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-lg">
              {title}
            </h2>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
              {description}
            </p>
          </div>
        </div>
        {children}
      </div>
    </section>
  );
}
