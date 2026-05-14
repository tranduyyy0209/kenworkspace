import type { Metadata } from "next";
import { PreplyChatPairs } from "@/components/preply-chat-pairs";

export const metadata: Metadata = {
  title: "Preply chat playground — Ken Workspace",
  description: "Generate Preply-style DM and lesson chat scenarios by subject.",
};

export default function PreplyChatsPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 md:py-10">
      <PreplyChatPairs />
    </div>
  );
}
