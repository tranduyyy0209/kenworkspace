import type { Metadata } from "next";
import { IeltsHubShell } from "@/components/ielts/hub/IeltsHubShell";
import { IeltsMistakesView } from "@/components/ielts/mistakes/IeltsMistakesView";

export const metadata: Metadata = {
  title: "IELTS Mistake Log — Ken Workspace",
  description: "IELTS mistake log: 8 rules, spaced redo of wrong questions, paraphrase cards.",
};

export default function IeltsMistakesPage() {
  return (
    <IeltsHubShell skill="mistakes">
      <IeltsMistakesView />
    </IeltsHubShell>
  );
}
