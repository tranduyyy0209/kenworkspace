import type {
  ChooseTwoBlock,
  Part2ContentData,
  Part3ContentData,
  PartContentMap,
} from "@/lib/listening-part-content";

export function hasListeningPartContent(content: PartContentMap | null | undefined): boolean {
  if (!content) return false;
  return Boolean(content.part1 || content.part2 || content.part3 || content.part4);
}

export function getChooseTwoBlocksForPart(
  partContent: PartContentMap,
  part: 2 | 3,
): ChooseTwoBlock[] | undefined {
  if (part === 2)
    return (partContent.part2 as Part2ContentData | undefined)?.chooseTwoBlocks;
  if (part === 3)
    return (partContent.part3 as Part3ContentData | undefined)?.chooseTwoBlocks;
  return undefined;
}
