"use client";

import dynamic from "next/dynamic";

/**
 * StudyKitChatMarkdown loaded only when a chat message is shown: react-markdown
 * + KaTeX are ~120 KB (gzip) that Listening / Reading pages no longer download
 * up front, since the AI chat opens only on demand.
 */
export const StudyKitChatMarkdown = dynamic(
  () => import("@/components/study-kit-chat-markdown").then((m) => m.StudyKitChatMarkdown),
  {
    ssr: false,
    loading: () => <span className="text-sm text-zinc-400">…</span>,
  },
);
