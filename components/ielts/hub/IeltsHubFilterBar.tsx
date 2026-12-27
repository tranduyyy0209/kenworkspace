"use client";

import { Search } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { IeltsHubSkill } from "@/lib/ielts-hub-types";
import { ieltsHubSkillTheme } from "@/lib/ielts-hub-skill-theme";
import { IeltsHubBadge } from "@/components/ielts/hub/IeltsHubBadge";
import { useI18n } from "@/components/i18n-provider";

const VISIBLE_CHIPS = 8;

export type HubTab = {
  key: string;
  label: string;
  count?: number;
  active: boolean;
  onSelect: () => void;
};

export type HubChip = {
  key: string;
  label: string;
  title?: string;
  count: number;
  active: boolean;
  disabled?: boolean;
  onToggle: () => void;
};

/** The one filter row every skill uses: tabs, search, then chips for the open tab. */
export function IeltsHubFilterBar({
  skill,
  tabs,
  chips = [],
  query,
  onQueryChange,
}: {
  skill: IeltsHubSkill;
  tabs: HubTab[];
  chips?: HubChip[];
  query: string;
  onQueryChange: (query: string) => void;
}) {
  const { t } = useI18n();
  const theme = ieltsHubSkillTheme(skill);
  const [showAll, setShowAll] = useState(false);
  const hidden = chips.length - VISIBLE_CHIPS;
  const visible = showAll ? chips : chips.slice(0, VISIBLE_CHIPS);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1 rounded-xl bg-zinc-100/90 p-1 dark:bg-zinc-800/80">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={tab.onSelect}
              aria-pressed={tab.active}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:text-sm ${
                tab.active
                  ? theme.segmentActive
                  : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
              }`}
            >
              {tab.label}
              <Count value={tab.count} />
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={t("ieltsHubSearchPlaceholder")}
            aria-label={t("ieltsHubSearchPlaceholder")}
            className={`w-full rounded-xl border border-zinc-200 bg-white py-2 pl-9 pr-3 text-sm text-zinc-900 outline-none transition dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 ${theme.searchFocus}`}
          />
        </div>
      </div>

      {chips.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {visible.map((chip) => (
            <IeltsHubBadge
              key={chip.key}
              active={chip.active}
              disabled={chip.disabled}
              onClick={chip.onToggle}
              title={chip.title ?? chip.label}
            >
              {chip.label}
              <Count value={chip.count || undefined} />
            </IeltsHubBadge>
          ))}
          {hidden > 0 ? (
            <IeltsHubBadge active={false} onClick={() => setShowAll((v) => !v)}>
              {showAll
                ? t("ieltsHubLessTypes")
                : t("ieltsHubMoreTypes").replace("{n}", String(hidden))}
            </IeltsHubBadge>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function Count({ value }: { value?: number }): ReactNode {
  return value === undefined ? null : (
    <span className="ml-1 opacity-60">({value})</span>
  );
}
