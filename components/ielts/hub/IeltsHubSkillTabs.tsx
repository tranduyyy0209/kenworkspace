"use client";

import Link from "next/link";
import {
  BookText,
  Headphones,
  Mic,
  PenLine,
} from "lucide-react";
import type { IeltsHubSkill } from "@/lib/ielts-hub-types";
import { useI18n } from "@/components/i18n-provider";

const SKILLS: {
  id: IeltsHubSkill;
  labelKey: "read" | "listen" | "write" | "speak";
  icon: typeof BookText;
  href: string;
}[] = [
  { id: "reading", labelKey: "read", icon: BookText, href: "/ielts/reading" },
  {
    id: "listening",
    labelKey: "listen",
    icon: Headphones,
    href: "/ielts/listening",
  },
  { id: "writing", labelKey: "write", icon: PenLine, href: "/ielts/writing" },
  { id: "speaking", labelKey: "speak", icon: Mic, href: "/ielts/speaking" },
];

const SKILL_ACTIVE: Record<IeltsHubSkill, string> = {
  reading:
    "bg-emerald-500/10 text-emerald-800 ring-1 ring-emerald-500/25 dark:bg-emerald-500/15 dark:text-emerald-200 dark:ring-emerald-400/30",
  listening:
    "bg-amber-500/10 text-amber-900 ring-1 ring-amber-500/25 dark:bg-amber-500/15 dark:text-amber-100 dark:ring-amber-400/30",
  writing:
    "bg-rose-500/10 text-rose-800 ring-1 ring-rose-500/25 dark:bg-rose-500/15 dark:text-rose-100 dark:ring-rose-400/30",
  speaking:
    "bg-sky-500/10 text-sky-800 ring-1 ring-sky-500/25 dark:bg-sky-500/15 dark:text-sky-100 dark:ring-sky-400/30",
};

const SKILL_ICON: Record<IeltsHubSkill, string> = {
  reading: "text-emerald-600 dark:text-emerald-400",
  listening: "text-amber-600 dark:text-amber-400",
  writing: "text-rose-600 dark:text-rose-400",
  speaking: "text-sky-600 dark:text-sky-400",
};

export function IeltsHubSkillTabs({ active }: { active: IeltsHubSkill }) {
  const { t } = useI18n();

  return (
    <nav
      className="border-b border-zinc-200 bg-gradient-to-r from-white via-zinc-50/80 to-white px-2 py-2 dark:border-zinc-700 dark:from-zinc-900 dark:via-zinc-900/90 dark:to-zinc-900 sm:px-3"
      aria-label="IELTS skills"
    >
      <div className="flex flex-wrap gap-1">
      {SKILLS.map(({ id, labelKey, icon: Icon, href }) => {
        const isActive = id === active;
        return (
          <Link
            key={id}
            href={href}
            className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition sm:text-sm ${
              isActive
                ? SKILL_ACTIVE[id]
                : "text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            }`}
            aria-current={isActive ? "page" : undefined}
          >
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white/80 shadow-sm dark:bg-zinc-950/40 ${
                isActive ? SKILL_ICON[id] : "text-zinc-400"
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
