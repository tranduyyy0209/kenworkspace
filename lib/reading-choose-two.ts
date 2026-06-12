import type { ChooseTwoPair } from "@/lib/listening-choose-two-score";
import type { ReadingContentMap } from "@/lib/reading-content";

export function collectReadingChooseTwoPairs(
  content: ReadingContentMap | null | undefined,
): ChooseTwoPair[] {
  if (!content) return [];
  const pairs: ChooseTwoPair[] = [];
  for (const part of [1, 2, 3] as const) {
    for (const block of content.parts[part].blocks) {
      if (block.type === "chooseTwo" && block.qNums.length >= 2) {
        pairs.push([block.qNums[0], block.qNums[1]]);
      }
    }
  }
  return pairs;
}
