function escapeDiaryHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

const DIARY_PROMPT_BLOCK_RE = /<p>\s*<strong>Prompt:<\/strong>[\s\S]*?<\/p>/i;

/** Split stored HTML into the prompt line (anywhere) and everything else. */
export function splitDiaryPromptBlock(html: string): {
  promptHtml: string | null;
  restHtml: string;
} {
  const trimmed = html.trim();
  if (!trimmed) {
    return { promptHtml: null, restHtml: "" };
  }
  const match = trimmed.match(DIARY_PROMPT_BLOCK_RE);
  if (!match || match.index === undefined) {
    return { promptHtml: null, restHtml: trimmed };
  }
  const promptHtml = match[0];
  const restHtml = (
    trimmed.slice(0, match.index) + trimmed.slice(match.index + promptHtml.length)
  ).trim();
  return { promptHtml, restHtml };
}

export function composeDiaryBody(parts: {
  promptHtml?: string | null;
  restHtml?: string;
}): string {
  const blocks: string[] = [];
  if (parts.promptHtml?.trim()) {
    blocks.push(parts.promptHtml.trim());
  }
  if (parts.restHtml?.trim()) {
    blocks.push(parts.restHtml.trim());
  }
  return blocks.join("");
}

/** Topic line always first; existing prompt block (if any) is replaced. */
export function insertDiaryTopicAtTop(html: string, topic: string): string {
  const { restHtml } = splitDiaryPromptBlock(html);
  const escaped = escapeDiaryHtml(topic.trim()).replace(/\n/g, "<br/>");
  return composeDiaryBody({
    promptHtml: `<p><strong>Prompt:</strong> ${escaped}</p>`,
    restHtml,
  });
}

/** Quick-mode templates sit below the prompt, not above it. */
export function insertDiaryQuickModeBelowPrompt(
  html: string,
  quickModeHtml: string,
): string {
  const { promptHtml, restHtml } = splitDiaryPromptBlock(html);
  const plainRest = restHtml
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const newRest = !plainRest ? quickModeHtml : `${quickModeHtml}${restHtml}`;
  return composeDiaryBody({ promptHtml, restHtml: newRest });
}
