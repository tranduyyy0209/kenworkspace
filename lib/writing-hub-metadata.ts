import { getWritingContent } from "@/lib/writing-content";
import {
  TASK1_LABEL,
  TASK2_LABEL,
  classifyWritingTask1Type,
  classifyWritingTask2Topic,
  type WritingHubTestMeta,
} from "@/lib/writing-hub-options";

export function getWritingHubTestMeta(
  setId: string,
  testId: string,
): WritingHubTestMeta | null {
  const content = getWritingContent(setId, testId);
  if (!content) return null;
  const task1Type = classifyWritingTask1Type(content.task1.prompt);
  const task2Topic = classifyWritingTask2Topic(content.task2.prompt);
  return {
    task1Type,
    task2Topic,
    task1TypeLabel: TASK1_LABEL[task1Type],
    task2TopicLabel: TASK2_LABEL[task2Topic],
  };
}
