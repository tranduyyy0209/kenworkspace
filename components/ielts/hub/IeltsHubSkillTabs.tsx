"use client";

import Link from "next/link";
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

export function IeltsHubSkillTabs({ active }: { active: IeltsHubSkill }) {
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
      </div>
    </nav>
  );
}
