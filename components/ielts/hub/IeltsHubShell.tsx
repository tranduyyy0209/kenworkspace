"use client";

import type { ReactNode } from "react";
import type { IeltsHubSkill } from "@/lib/ielts-hub-types";
import { IeltsHubSkillTabs } from "@/components/ielts/hub/IeltsHubSkillTabs";

export function IeltsHubShell({
  skill,
  children,
}: {
  skill: IeltsHubSkill;
  children: ReactNode;
}) {
  return (
    <div className="w-full overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 shadow-sm dark:border-zinc-700 dark:bg-zinc-950">
      <IeltsHubSkillTabs active={skill} />
      <div className="bg-zinc-50 p-3 sm:p-4 dark:bg-zinc-950">{children}</div>
    </div>
  );
}
