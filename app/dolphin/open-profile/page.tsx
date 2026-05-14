import type { Metadata } from "next";
import { DolphinOpenProfileView } from "@/components/dolphin/dolphin-open-profile-view";

export const metadata: Metadata = {
  title: "Open Dolphin profile — Ken Workspace",
  description:
    "Start Dolphin Anty profiles (tutor & student) and generate a Pre-trial chat pair by subject.",
};

export default function DolphinOpenProfilePage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:py-10">
      <DolphinOpenProfileView />
    </div>
  );
}
