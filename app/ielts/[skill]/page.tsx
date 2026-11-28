import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { IeltsHubSkillBody } from "@/components/ielts/hub/IeltsHubSkillBody";
import { IeltsHubShell } from "@/components/ielts/hub/IeltsHubShell";
import {
  getIeltsHubCards,
  getIeltsHubPracticeSectionCards,
  ieltsHubPracticeTypeOptions,
  isIeltsHubSkill,
} from "@/lib/ielts-hub-catalog";
import { ieltsHubLibraryStats } from "@/lib/ielts-hub-stats";
import type { IeltsHubData } from "@/lib/ielts-hub-types";
import type { IeltsHubSkill } from "@/lib/ielts-hub-types";

type Props = { params: Promise<{ skill: string }> };

const TITLES: Record<IeltsHubSkill, string> = {
  reading: "IELTS Reading practice",
  listening: "IELTS Listening practice",
  writing: "IELTS Writing practice",
  speaking: "IELTS Speaking practice",
};

const HUB_DESCRIPTIONS: Record<IeltsHubSkill, string> = {
  reading: "Cambridge IELTS Reading — passage cards, full tests, and practice by question type.",
  listening: "Cambridge IELTS Listening — part cards, full tests, and practice by question type.",
  writing: "Cambridge IELTS Writing — Task 1 & 2 cards with chart-type and topic filters.",
  speaking: "Topic-first Speaking practice — custom decks, mock exams, and recordings.",
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { skill } = await params;
  if (!isIeltsHubSkill(skill)) return { title: "IELTS practice" };
  return {
    title: `${TITLES[skill]} — Ken Workspace`,
    description: HUB_DESCRIPTIONS[skill],
  };
}

export default async function IeltsSkillHubPage({ params }: Props) {
  const { skill } = await params;
  if (!isIeltsHubSkill(skill)) notFound();

  // Built server-side: only the card list goes to the browser, not the test data.
  const data: IeltsHubData = {
    cards: getIeltsHubCards(skill),
    sectionCards: getIeltsHubPracticeSectionCards(skill),
    practiceTypeOptions: ieltsHubPracticeTypeOptions(skill),
    libraryStats: ieltsHubLibraryStats(skill),
  };

  return (
    <IeltsHubShell skill={skill}>
      <Suspense fallback={<p className="p-4 text-sm text-zinc-500">Loading…</p>}>
        <IeltsHubSkillBody skill={skill} data={data} />
      </Suspense>
    </IeltsHubShell>
  );
}
