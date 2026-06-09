import type { Metadata } from "next";
import { DolphinOpenProfileView } from "@/components/dolphin/dolphin-open-profile-view";
import { PreplySectionTabs } from "@/components/dolphin/preply-section-tabs";

export const metadata: Metadata = {
  title: "Preply lesson chats — Ken Workspace",
  description:
    "Configure subject, lesson length, and Dolphin profiles — automation runs in Preply chat.",
};

export default function PreplyChatsPage() {
  return (
    <section
      className="mx-auto w-full max-w-6xl rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-700 dark:bg-zinc-900 md:p-5"
      aria-labelledby="preply-chats-main-heading"
    >
      <PreplySectionTabs />
      <DolphinOpenProfileView
        variant="embedded"
        preplyLessonChatsLayout
        showLessonChatsHeading={false}
      />
    </section>
  );
}
