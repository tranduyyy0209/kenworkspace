export const WRITING_CUSTOM_TEST_ID = "main";

export function writingCustomTestIdForPrompt(promptId: string): string {
  return promptId;
}

export function writingCustomSetId(topicId: string): string {
  return `custom:${topicId}`;
}

export function isWritingCustomSetId(setId: string): boolean {
  return setId.startsWith("custom:");
}

export function writingCustomTopicIdFromSetId(setId: string): string | null {
  if (!isWritingCustomSetId(setId)) return null;
  const id = setId.slice("custom:".length).trim();
  return id || null;
}

export function writingCustomPracticePath(topicId: string): string {
  return `/ielts-writing/custom/${encodeURIComponent(topicId)}`;
}

export function writingCustomSharePath(topicId: string): string {
  return `/ielts-writing/custom/share/${encodeURIComponent(topicId)}`;
}
