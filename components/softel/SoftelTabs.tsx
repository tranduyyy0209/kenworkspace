"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Mail, FileText } from "lucide-react";

const TABS = [
  { href: "/softel", label: "Ticket khách", icon: Mail },
  { href: "/softel/policies", label: "Chính sách", icon: FileText },
] as const;

export function SoftelTabs() {
  const pathname = usePathname() ?? "";
  return (
    <div className="mb-6 flex gap-2 border-b border-zinc-200 dark:border-zinc-800">
      {TABS.map((tab) => {
        const active = pathname === tab.href;
        const Icon = tab.icon;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={[
              "flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition",
              active
                ? "border-zinc-900 text-zinc-900 dark:border-zinc-100 dark:text-zinc-100"
                : "border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200",
            ].join(" ")}
          >
            <Icon className="h-4 w-4" aria-hidden />
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
