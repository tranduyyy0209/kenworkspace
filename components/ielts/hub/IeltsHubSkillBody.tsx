"use client";

import type { IeltsHubSkill } from "@/lib/ielts-hub-types";
import { IeltsHubContent } from "@/components/ielts/hub/IeltsHubContent";
import { SpeakingHubHome } from "@/components/ielts/hub/SpeakingHubHome";

export function IeltsHubSkillBody({ skill }: { skill: IeltsHubSkill }) {
  if (skill === "speaking") {
    return <SpeakingHubHome />;
  }
  return <IeltsHubContent key={skill} skill={skill} />;
}
