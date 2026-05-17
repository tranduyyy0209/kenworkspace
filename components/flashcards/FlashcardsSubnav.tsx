"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useI18n } from "@/components/i18n-provider";

const tabs = [
  { href: "/flashcards", labelKey: "flashcardNavCollections" as const },
  { href: "/flashcards/practice", labelKey: "flashcardNavPractice" as const },
];

export function FlashcardsSubnav() {
  const pathname = usePathname();
  const { t } = useI18n();

  return (
    <nav
      className="mb-6 flex gap-1 rounded-lg border border-zinc-200 bg-zinc-50 p-1 dark:border-zinc-800 dark:bg-zinc-900/80"
      aria-label="Vocabulary"
    >
      {tabs.map((tab) => {
        const active =
          tab.href === "/flashcards"
            ? pathname === "/flashcards"
            : pathname.startsWith("/flashcards/practice");
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`flex-1 rounded-md px-3 py-2 text-center text-sm font-medium transition-colors sm:flex-none sm:px-5 ${
              active
                ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-100"
                : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
            }`}
          >
            {t(tab.labelKey)}
          </Link>
        );
      })}
    </nav>
  );
}
