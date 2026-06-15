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
  reading: "border-emerald-600 text-emerald-700 dark:border-emerald-400 dark:text-emerald-300",
  listening: "border-amber-500 text-amber-700 dark:border-amber-400 dark:text-amber-300",
  writing: "border-rose-500 text-rose-700 dark:border-rose-400 dark:text-rose-300",
  speaking: "border-sky-600 text-sky-700 dark:border-sky-400 dark:text-sky-300",
};

export function IeltsHubSkillTabs({ active }: { active: IeltsHubSkill }) {
  const { t } = useI18n();

  return (
    <nav
      className="flex flex-wrap gap-0.5 border-b border-zinc-200 bg-white px-2 dark:border-zinc-700 dark:bg-zinc-900 sm:px-3"
      aria-label="IELTS skills"
    >
      {SKILLS.map(({ id, labelKey, icon: Icon, href }) => {
        const isActive = id === active;
        return (
          <Link
            key={id}
            href={href}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition sm:text-sm ${
              isActive
                ? SKILL_ACTIVE[id]
                : "border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
            }`}
            aria-current={isActive ? "page" : undefined}
          >
            <Icon className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" aria-hidden />
            {t(labelKey)}
          </Link>
        );
      })}
    </nav>
  );
}
