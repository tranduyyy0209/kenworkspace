import type { Metadata } from "next";
import { ReferralLinkPanel } from "@/components/dolphin/referral-link-panel";

export const metadata: Metadata = {
  title: "Preply Referral Links — Ken Workspace",
  description: "Open a Farm profile in Dolphin Anty and grab the Preply referral link automatically.",
};

export default function ReferralLinksPage() {
  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <h1 className="mb-4 text-lg font-semibold text-zinc-900 dark:text-zinc-50">
        Referral Links
      </h1>
      <ReferralLinkPanel />
    </div>
  );
}
