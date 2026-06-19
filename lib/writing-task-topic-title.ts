const SUMMARISE_TAIL =
  /\.\s*(?:Summarise|Write)\b[\s\S]*$/i;

const TASK1_BOILERPLATE =
  /^(?:You should spend about \d+ minutes on this task\.\s*|Write at least \d+ words\.\s*)+/i;

const TASK1_SUBJECT_PATTERNS: RegExp[] = [
  /^The first table below shows changes in (.+?)(?:\.|$)/i,
  /^The first table below shows (.+?)(?:\.|$)/i,
  /^The first chart below shows how (.+?)(?:\.\s*The\b|$)/i,
  /^The charts below show what (.+?)(?:\.|$)/i,
  /^The charts below give information about (.+?)(?:\.|$)/i,
  /^The (?:bar |line |pie )?charts? below show(?:s)? (.+?)(?:\.|$)/i,
  /^The tables? below give(?:s)? information about (.+?)(?:\.|$)/i,
  /^The graphs? below show(?:s)? (.+?)(?:\.|$)/i,
  /^The (?:two )?maps? below show(?:s)? (.+?)(?:\.|$)/i,
  /^The plans? below show(?:s)? (.+?)(?:\.|$)/i,
  /^The diagrams? below show(?:s)? (.+?)(?:\.|$)/i,
  /^The diagram below shows how (.+?)(?:\.|$)/i,
  /^The table below shows (.+?)(?:\.|$)/i,
  /^The graph below shows (.+?)(?:\.|$)/i,
  /^The chart below shows how (.+?)(?:\.|$)/i,
  /^The chart below shows (.+?)(?:\.|$)/i,
];

function normalizeTask1Prompt(prompt: string): string {
  return prompt.replace(TASK1_BOILERPLATE, "").replace(SUMMARISE_TAIL, "").trim();
}

function trimTopicTail(raw: string): string {
  return raw
    .replace(/\s+from \d{4} to \d{4}.*$/i, "")
    .replace(/\s+in (?:the )?(?:year )?\d{4}.*$/i, "")
    .replace(/\s+between \d{4}.*$/i, "")
    .replace(/\s+during the year.*$/i, "")
    .replace(/\s+in five European countries.*$/i, "")
    .replace(/\s+in six areas of the world.*$/i, "")
    .replace(/\s+in \d{4} and how\b.*$/i, "")
    .replace(/\s+as it is now\b.*$/i, "")
    .trim();
}

function formatTopicTitle(raw: string, maxLen = 64): string {
  let t = trimTopicTail(raw.replace(/\s+/g, " ").trim());
  if (!t) return "Writing task";

  if (t.length > maxLen) {
    const cut = t.slice(0, maxLen);
    const lastSpace = cut.lastIndexOf(" ");
    t = (lastSpace > 28 ? cut.slice(0, lastSpace) : cut) + "…";
  }

  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Short card title from a Task 1 prompt (topic, not chart type). */
export function writingTask1TopicTitle(prompt: string): string {
  const base = normalizeTask1Prompt(prompt);

  for (const re of TASK1_SUBJECT_PATTERNS) {
    const m = base.match(re);
    if (m?.[1]?.trim()) return formatTopicTitle(m[1]);
  }

  const fallback = base
    .replace(/^The\s+[\w\s]+below\s+/i, "")
    .replace(/\.\s*The\s+.*$/, "");
  return formatTopicTitle(fallback || base);
}

/** Short card title from a Task 2 prompt (first sentence / question gist). */
export function writingTask2TopicTitle(prompt: string): string {
  const first =
    prompt
      .split(/\n/)
      .map((l) => l.trim())
      .find(Boolean) ?? prompt;

  const stripped = first
    .replace(
      /^(Some people think that|Many people believe that|It is argued that|It is often said that)\s+/i,
      "",
    )
    .replace(/\s*To what extent\b[\s\S]*$/i, "")
    .replace(/\s*Discuss both\b[\s\S]*$/i, "")
    .trim();

  return formatTopicTitle(stripped, 72);
}
