"use client";

import Link from "next/link";
import { ClipboardCheck, NotebookPen } from "lucide-react";
import type { IeltsHubSkill } from "@/lib/ielts-hub-types";
import { ieltsHubSkillTheme } from "@/lib/ielts-hub-skill-theme";
import { useI18n } from "@/components/i18n-provider";

const SKILLS: {
  id: IeltsHubSkill;
  labelKey: "read" | "listen" | "write" | "speak";
  href: string;
}[] = [
  { id: "reading", labelKey: "read", href: "/ielts/reading" },
  { id: "listening", labelKey: "listen", href: "/ielts/listening" },
  { id: "writing", labelKey: "write", href: "/ielts/writing" },
  { id: "speaking", labelKey: "speak", href: "/ielts/speaking" },
];

/** The mistake log and the progress checklist sit after the four skills. */
export type IeltsHubTab = IeltsHubSkill | "mistakes" | "progress";

const PROGRESS_TAB_ACTIVE =
  "bg-teal-500/10 text-teal-800 ring-1 ring-teal-500/25 dark:bg-teal-500/15 dark:text-teal-200 dark:ring-teal-400/30";

const MISTAKES_TAB_ACTIVE =
  "bg-rose-500/10 text-rose-800 ring-1 ring-rose-500/25 dark:bg-rose-500/15 dark:text-rose-200 dark:ring-rose-400/30";

export function IeltsHubSkillTabs({ active }: { active: IeltsHubTab }) {
  const { t } = useI18n();

  return (
    <nav
      className="border-b border-zinc-200 bg-gradient-to-r from-white via-zinc-50/80 to-white px-2 py-2 dark:border-zinc-700 dark:from-zinc-900 dark:via-zinc-900/90 dark:to-zinc-900 sm:px-3"
      aria-label="IELTS skills"
    >
      <div className="flex flex-wrap gap-1">
        {SKILLS.map(({ id, labelKey, href }) => {
          const isActive = id === active;
          const theme = ieltsHubSkillTheme(id);
          const Icon = theme.icon;
          return (
            <Link
              key={id}
              href={href}
              className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition sm:text-sm ${
                isActive
                  ? theme.tabActive
                  : "text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              }`}
              aria-current={isActive ? "page" : undefined}
            >
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white/80 shadow-sm dark:bg-zinc-950/40 ${
                  isActive ? theme.tabIcon : "text-zinc-400"
                }`}
              >
                <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden />
              </span>
              {t(labelKey)}
            </Link>
          );
        })}
        <Link
          href="/ielts/mistakes"
          className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition sm:text-sm ${
            active === "mistakes"
              ? MISTAKES_TAB_ACTIVE
              : "text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          }`}
          aria-current={active === "mistakes" ? "page" : undefined}
        >
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white/80 shadow-sm dark:bg-zinc-950/40 ${
              active === "mistakes" ? "text-rose-600 dark:text-rose-400" : "text-zinc-400"
            }`}
          >
            <NotebookPen className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden />
          </span>
          {t("ieltsMistakeLog")}
        </Link>
        <Link
          href="/ielts/progress"
          className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition sm:text-sm ${
            active === "progress"
              ? PROGRESS_TAB_ACTIVE
              : "text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          }`}
          aria-current={active === "progress" ? "page" : undefined}
        >
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white/80 shadow-sm dark:bg-zinc-950/40 ${
              active === "progress" ? "text-teal-600 dark:text-teal-400" : "text-zinc-400"
            }`}
          >
            <ClipboardCheck className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden />
          </span>
          {t("ieltsProgress")}
        </Link>
      </div>
    </nav>
  );
}
