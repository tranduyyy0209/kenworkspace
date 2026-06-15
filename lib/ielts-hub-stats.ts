import type { IeltsHubSkill } from "@/lib/ielts-hub-types";
import {
  getIeltsHubCards,
  getIeltsHubPracticeSectionCards,
  ieltsHubPracticeTypeOptions,
} from "@/lib/ielts-hub-catalog";

export type IeltsHubLibraryStats = {
  testCount: number;
  passageCount: number;
  sectionCount: number;
  questionTypeCount: number;
};

export function ieltsHubLibraryStats(skill: IeltsHubSkill): IeltsHubLibraryStats {
  const cards = getIeltsHubCards(skill);
  const sections = getIeltsHubPracticeSectionCards(skill);
  const types = ieltsHubPracticeTypeOptions(skill);
  return {
    testCount: cards.filter((c) => c.kind === "full").length,
    passageCount: cards.filter((c) => c.kind === "passage").length,
    sectionCount: sections.length,
    questionTypeCount: types.length,
  };
}
