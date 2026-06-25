import { notFound } from "next/navigation";
import { isIeltsHubSkill } from "@/lib/ielts-hub-catalog";
import type { IeltsHubSkill } from "@/lib/ielts-hub-types";
import { IeltsHubHistoryPage } from "@/components/ielts/hub/IeltsHubHistoryPage";

type Props = { params: Promise<{ skill: string }> };

export default async function IeltsSkillHistoryPage({ params }: Props) {
  const { skill } = await params;
  if (!isIeltsHubSkill(skill)) notFound();
  return <IeltsHubHistoryPage skill={skill as IeltsHubSkill} />;
}
