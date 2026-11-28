"use client";

import type { IeltsHubData, IeltsHubSkill } from "@/lib/ielts-hub-types";
import { IeltsHubContent } from "@/components/ielts/hub/IeltsHubContent";

export function IeltsHubSkillBody({
  skill,
  data,
}: {
  skill: IeltsHubSkill;
  data: IeltsHubData;
}) {
  return <IeltsHubContent key={skill} skill={skill} data={data} />;
}
