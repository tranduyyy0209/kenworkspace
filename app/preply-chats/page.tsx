import type { Metadata } from "next";
import { PreplySectionTabs } from "@/components/dolphin/preply-section-tabs";
import { PreplyChatView } from "@/components/dolphin/preply-chat-view";

export const metadata: Metadata = {
  title: "Preply lesson chats — Ken Workspace",
  description: "Generate and preview Preply in-lesson chat scripts.",
};

export default function PreplyChatsPage() {
  return (
    <section
      className="mx-auto w-full max-w-6xl rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-700 dark:bg-zinc-900 md:p-5"
      aria-labelledby="preply-chats-main-heading"
    >
      <PreplySectionTabs />
      <PreplyChatView />
    </section>
  );
}
