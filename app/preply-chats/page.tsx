import type { Metadata } from "next";
import { DolphinOpenProfileView } from "@/components/dolphin/dolphin-open-profile-view";

export const metadata: Metadata = {
  title: "Preply lesson chats — Ken Workspace",
  description:
    "Configure subject, lesson length, and Dolphin profiles — automation runs in Preply chat.",
};

export default function PreplyChatsPage() {
  return (
    <section
      className="mx-auto max-w-7xl px-4 py-8 md:py-10"
      aria-labelledby="preply-chats-main-heading"
    >
      <DolphinOpenProfileView variant="embedded" preplyLessonChatsLayout />
    </section>
  );
}
