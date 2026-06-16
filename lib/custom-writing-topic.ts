import type { WritingPrompt } from "@/lib/writing-custom-storage";

export const WRITING_TOPIC_SHARED_TEST_ID = "main";

export type WritingPaginatedPrompt = {
  promptId: string;
  task: 1 | 2;
  number: number;
  taskTitle: string;
  promptText: string;
  imageUrl: string | null;
  indexInTask: number;
  taskTotal: number;
};

function sortPrompts(prompts: WritingPrompt[]): WritingPrompt[] {
  return [...prompts].sort((a, b) => {
    if (a.task !== b.task) return a.task - b.task;
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });
}

export function buildWritingPromptPages(
  prompts: WritingPrompt[],
  taskTitle: (task: 1 | 2) => string,
): WritingPaginatedPrompt[] {
  const sorted = sortPrompts(prompts);
  const taskTotals: Record<1 | 2, number> = { 1: 0, 2: 0 };
  for (const p of sorted) {
    taskTotals[p.task] += 1;
  }

  const taskCounters: Record<1 | 2, number> = { 1: 0, 2: 0 };
  return sorted.map((p) => {
    taskCounters[p.task] += 1;
    const indexInTask = taskCounters[p.task];
    return {
      promptId: p.id,
      task: p.task,
      number: indexInTask,
      taskTitle: taskTitle(p.task),
      promptText: p.promptText,
      imageUrl: p.imageUrl,
      indexInTask,
      taskTotal: taskTotals[p.task],
    };
  });
}
