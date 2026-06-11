"use client";

import { useState } from "react";
import { CallChatPanel } from "@/components/livekit/CallChatPanel";
import { WatchPartySubtitlePanel } from "@/components/livekit/WatchPartySubtitlePanel";
import { useI18n } from "@/components/i18n-provider";
import type { VttCue } from "@/lib/vtt-parse";

type Tab = "chat" | "subtitles";

type Props = {
  roomDisplayName: string;
  subtitleCues: VttCue[];
  hasSubtitleSource: boolean;
  currentTime: number;
  mediaKey: string;
  className?: string;
  fillHeight?: boolean;
  onToggle?: () => void;
  activeTab?: Tab;
  onTabChange?: (tab: Tab) => void;
  unreadChatCount?: number;
};

export function WatchPartySidePanel({
  roomDisplayName,
  subtitleCues,
  hasSubtitleSource,
  currentTime,
  mediaKey,
  className = "",
  fillHeight = false,
  onToggle,
  activeTab,
  onTabChange,
  unreadChatCount = 0,
}: Props) {
  const { t } = useI18n();
  const [internalTab, setInternalTab] = useState<Tab>("subtitles");
  const tab = activeTab ?? internalTab;
  const setTab = onTabChange ?? setInternalTab;

  const shell = fillHeight
    ? "flex min-h-0 flex-1 flex-col overflow-hidden bg-white text-zinc-900"
    : "flex h-full min-h-0 max-h-full flex-col overflow-hidden bg-white text-zinc-900";

  return (
    <div className={`${shell} ${className}`}>
      <div className="flex shrink-0 items-center gap-1 border-b border-zinc-200 bg-zinc-50/90 px-2 py-2">
        <button
          type="button"
          onClick={() => setTab("chat")}
          className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors ${
            tab === "chat"
              ? "bg-white text-zinc-900 shadow-sm ring-1 ring-zinc-200"
              : "text-zinc-500 hover:text-zinc-700"
          }`}
        >
          <span className="inline-flex items-center justify-center gap-1">
            Chat
            {unreadChatCount > 0 && tab !== "chat" ? (
              <span
                className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white"
                aria-label={`${unreadChatCount} new messages`}
              >
                {unreadChatCount > 9 ? "9+" : unreadChatCount}
              </span>
            ) : null}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setTab("subtitles")}
          className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors ${
            tab === "subtitles"
              ? "bg-red-50 text-red-600 ring-1 ring-red-200"
              : "text-zinc-500 hover:text-zinc-700"
          }`}
        >
          Subtitles{subtitleCues.length > 0 ? ` (${subtitleCues.length})` : ""}
        </button>
        {onToggle ? (
          <button
            type="button"
            onClick={onToggle}
            className="shrink-0 px-1.5 text-[11px] font-medium text-zinc-400 transition-colors hover:text-zinc-600"
          >
            {t("meetsToggleChatHide")}
          </button>
        ) : null}
      </div>

      {tab === "chat" ? (
        <CallChatPanel
          variant="watch"
          roomDisplayName={roomDisplayName}
          fillHeight
          hideHeader
          className="min-h-0 flex-1 border-0 shadow-none rounded-none max-h-none"
        />
      ) : null}
      <div
        className={
          tab === "subtitles"
            ? "flex min-h-0 flex-1 flex-col overflow-hidden"
            : "hidden"
        }
      >
        <WatchPartySubtitlePanel
          cues={subtitleCues}
          currentTime={currentTime}
          mediaKey={mediaKey}
          hasSubtitleSource={hasSubtitleSource}
          visible={tab === "subtitles"}
        />
      </div>
    </div>
  );
}
