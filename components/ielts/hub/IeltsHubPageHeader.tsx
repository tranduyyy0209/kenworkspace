"use client";

import { Search } from "lucide-react";
import type { IeltsHubSkill } from "@/lib/ielts-hub-types";
import { ieltsHubSkillTheme } from "@/lib/ielts-hub-skill-theme";

type Props = {
  skill: IeltsHubSkill;
  title: string;
  subtitle: string;
  resultLine: string;
  query: string;
  onQueryChange: (query: string) => void;
  searchPlaceholder: string;
};

export function IeltsHubPageHeader({
  skill,
  title,
  subtitle,
  resultLine,
  query,
  onQueryChange,
  searchPlaceholder,
}: Props) {
  const theme = ieltsHubSkillTheme(skill);
  const Icon = theme.icon;

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span
            className={`flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br ${theme.iconBadge} text-white shadow-md ${theme.iconShadow}`}
          >
            <Icon className="h-4 w-4" aria-hidden />
          </span>
          <div>
            <h1 className="text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-lg">
              {title}
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">{subtitle}</p>
          </div>
        </div>
        <p className={`mt-2 text-xs font-medium ${theme.resultCount}`}>
          {resultLine}
        </p>
      </div>

      <div className="relative w-full sm:max-w-xs sm:shrink-0">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
          aria-hidden
        />
        <input
          type="search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={searchPlaceholder}
          className={`w-full rounded-xl border border-zinc-200 bg-white py-2.5 pl-9 pr-3 text-sm text-zinc-900 outline-none transition dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 ${theme.searchFocus}`}
        />
      </div>
    </div>
  );
}
