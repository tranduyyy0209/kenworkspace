"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useI18n } from "@/components/i18n-provider";
import type { TranslationKey } from "@/lib/i18n";

const TABS: { href: string; labelKey: TranslationKey; match: (path: string) => boolean }[] =
  [
    {
      href: "/dolphin/bulk-create",
      labelKey: "dolphin",
      match: (p) => p === "/dolphin" || p.startsWith("/dolphin/"),
    },
    {
      href: "/preply-chats",
      labelKey: "preplyChats",
      match: (p) => p === "/preply-chats" || p.startsWith("/preply-chats/"),
    },
    {
      href: "/preply-login",
      labelKey: "preplyLogin",
      match: (p) => p === "/preply-login" || p.startsWith("/preply-login/"),
    },
  ];

export function PreplySectionTabs() {
  const pathname = usePathname() ?? "";
  const { t } = useI18n();

  return (
    <nav
      className="mb-5 flex flex-wrap gap-1 border-b border-zinc-200 dark:border-zinc-700"
      aria-label={t("preplySectionNavAria")}
    >
      {TABS.map((tab) => {
        const active = tab.match(pathname);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={
              active
                ? "border-b-2 border-zinc-900 px-4 py-2.5 text-sm font-semibold text-zinc-900 dark:border-zinc-100 dark:text-zinc-50"
                : "border-b-2 border-transparent px-4 py-2.5 text-sm font-medium text-zinc-500 transition hover:border-zinc-300 hover:text-zinc-800 dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-zinc-200"
            }
            aria-current={active ? "page" : undefined}
          >
            {t(tab.labelKey)}
          </Link>
        );
      })}
    </nav>
  );
}
