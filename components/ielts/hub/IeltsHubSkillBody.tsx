"use client";

import type { IeltsHubSkill } from "@/lib/ielts-hub-types";
import { IeltsHubContent } from "@/components/ielts/hub/IeltsHubContent";

export function IeltsHubSkillBody({ skill }: { skill: IeltsHubSkill }) {
  return <IeltsHubContent key={skill} skill={skill} />;
}
