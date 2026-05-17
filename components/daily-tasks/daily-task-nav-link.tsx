"use client";

import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { isExternalDailyTaskHref } from "@/lib/daily-task-href";

type Props = {
  href: string;
  className?: string;
  children: ReactNode;
  onClick?: ComponentProps<"a">["onClick"];
};

/** Internal routes use Next Link; external URLs open in a new tab. */
export function DailyTaskNavLink({ href, className, children, onClick }: Props) {
  if (isExternalDailyTaskHref(href)) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
        onClick={onClick}
      >
        {children}
      </a>
    );
  }

  return (
    <Link href={href} className={className} onClick={onClick}>
      {children}
    </Link>
  );
}
