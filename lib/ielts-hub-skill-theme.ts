import type { LucideIcon } from "lucide-react";
import { BookText, Headphones, Mic, PenLine } from "lucide-react";
import type { IeltsHubSkill } from "@/lib/ielts-hub-types";

export type IeltsHubSkillTheme = {
  icon: LucideIcon;
  /** Gradient hero background */
  hero: string;
  heroBorder: string;
  heroBlur: string;
  /** Icon badge in hero / header */
  iconBadge: string;
  iconShadow: string;
  /** Active segment in filter panel */
  segmentActive: string;
  /** Search input focus */
  searchFocus: string;
  /** "Showing N results" line */
  resultCount: string;
  /** Uppercase filter group labels */
  filterLabel: string;
  /** Tab active state (skill tabs nav) */
  tabActive: string;
  tabIcon: string;
};

export const IELTS_HUB_SKILL_THEME: Record<IeltsHubSkill, IeltsHubSkillTheme> = {
  reading: {
    icon: BookText,
    hero: "from-emerald-50 via-white to-teal-50/80 dark:from-emerald-950/40 dark:via-zinc-900 dark:to-teal-950/20",
    heroBorder: "border-emerald-200/70 dark:border-emerald-500/20",
    heroBlur: "bg-emerald-400/10 dark:bg-emerald-500/15",
    iconBadge: "from-emerald-500 to-emerald-600",
    iconShadow: "shadow-emerald-500/25",
    segmentActive:
      "bg-white text-emerald-800 shadow-sm ring-1 ring-emerald-200/80 dark:bg-zinc-800 dark:text-emerald-100 dark:ring-emerald-500/30",
    searchFocus:
      "focus:border-emerald-300 focus:ring-2 focus:ring-emerald-200/60 dark:focus:border-emerald-500/50 dark:focus:ring-emerald-500/20",
    resultCount: "text-emerald-700/90 dark:text-emerald-300/90",
    filterLabel: "text-emerald-600/90 dark:text-emerald-400",
    tabActive:
      "bg-emerald-500/10 text-emerald-800 ring-1 ring-emerald-500/25 dark:bg-emerald-500/15 dark:text-emerald-200 dark:ring-emerald-400/30",
    tabIcon: "text-emerald-600 dark:text-emerald-400",
  },
  listening: {
    icon: Headphones,
    hero: "from-amber-50 via-white to-orange-50/80 dark:from-amber-950/40 dark:via-zinc-900 dark:to-orange-950/20",
    heroBorder: "border-amber-200/70 dark:border-amber-500/20",
    heroBlur: "bg-amber-400/10 dark:bg-amber-500/15",
    iconBadge: "from-amber-500 to-amber-600",
    iconShadow: "shadow-amber-500/25",
    segmentActive:
      "bg-white text-amber-900 shadow-sm ring-1 ring-amber-200/80 dark:bg-zinc-800 dark:text-amber-100 dark:ring-amber-500/30",
    searchFocus:
      "focus:border-amber-300 focus:ring-2 focus:ring-amber-200/60 dark:focus:border-amber-500/50 dark:focus:ring-amber-500/20",
    resultCount: "text-amber-800/90 dark:text-amber-300/90",
    filterLabel: "text-amber-700/90 dark:text-amber-400",
    tabActive:
      "bg-amber-500/10 text-amber-900 ring-1 ring-amber-500/25 dark:bg-amber-500/15 dark:text-amber-100 dark:ring-amber-400/30",
    tabIcon: "text-amber-600 dark:text-amber-400",
  },
  writing: {
    icon: PenLine,
    hero: "from-rose-50 via-white to-orange-50/80 dark:from-rose-950/40 dark:via-zinc-900 dark:to-orange-950/20",
    heroBorder: "border-rose-200/70 dark:border-rose-500/20",
    heroBlur: "bg-rose-400/10 dark:bg-rose-500/15",
    iconBadge: "from-rose-500 to-rose-600",
    iconShadow: "shadow-rose-500/25",
    segmentActive:
      "bg-white text-rose-800 shadow-sm ring-1 ring-rose-200/80 dark:bg-zinc-800 dark:text-rose-100 dark:ring-rose-500/30",
    searchFocus:
      "focus:border-rose-300 focus:ring-2 focus:ring-rose-200/60 dark:focus:border-rose-500/50 dark:focus:ring-rose-500/20",
    resultCount: "text-rose-700/90 dark:text-rose-300/90",
    filterLabel: "text-rose-600/90 dark:text-rose-400",
    tabActive:
      "bg-rose-500/10 text-rose-800 ring-1 ring-rose-500/25 dark:bg-rose-500/15 dark:text-rose-100 dark:ring-rose-400/30",
    tabIcon: "text-rose-600 dark:text-rose-400",
  },
  speaking: {
    icon: Mic,
    hero: "from-sky-50 via-white to-indigo-50/80 dark:from-sky-950/40 dark:via-zinc-900 dark:to-indigo-950/20",
    heroBorder: "border-sky-200/70 dark:border-sky-500/20",
    heroBlur: "bg-sky-400/10 dark:bg-sky-500/15",
    iconBadge: "from-sky-500 to-sky-600",
    iconShadow: "shadow-sky-500/25",
    segmentActive:
      "bg-white text-sky-800 shadow-sm ring-1 ring-sky-200/80 dark:bg-zinc-800 dark:text-sky-100 dark:ring-sky-500/30",
    searchFocus:
      "focus:border-sky-300 focus:ring-2 focus:ring-sky-200/60 dark:focus:border-sky-500/50 dark:focus:ring-sky-500/20",
    resultCount: "text-sky-700/90 dark:text-sky-300/90",
    filterLabel: "text-sky-600/90 dark:text-sky-400",
    tabActive:
      "bg-sky-500/10 text-sky-800 ring-1 ring-sky-500/25 dark:bg-sky-500/15 dark:text-sky-100 dark:ring-sky-400/30",
    tabIcon: "text-sky-600 dark:text-sky-400",
  },
};

export function ieltsHubSkillTheme(skill: IeltsHubSkill): IeltsHubSkillTheme {
  return IELTS_HUB_SKILL_THEME[skill];
}
