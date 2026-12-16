import type { Metadata } from "next";
import { IeltsHubShell } from "@/components/ielts/hub/IeltsHubShell";
import { IeltsProgressView } from "@/components/ielts/progress/IeltsProgressView";

export const metadata: Metadata = {
  title: "IELTS Progress — Ken Workspace",
  description: "Tick every Cambridge test part by part (Reading, Listening, Speaking, Writing) with your scores.",
};

export default function IeltsProgressPage() {
  return (
    <IeltsHubShell skill="progress">
      <IeltsProgressView />
    </IeltsHubShell>
  );
}
