import type { DiaryPrompt } from "@/lib/diary-prompts";

export type CueCardBlock =
  | { type: "intro"; text: string }
  | { type: "say"; text: string }
  | { type: "bullets"; items: string[] }
  | { type: "explain"; text: string }
  | { type: "line"; text: string };

function escapeDiaryHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Parse Cam Part 2 cue card text into display blocks. */
export function parseCueCardBlocks(raw: string): CueCardBlock[] {
  const lines = raw
    .trim()
    .split(/\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const blocks: CueCardBlock[] = [];
  let i = 0;

  const intro: string[] = [];
  while (i < lines.length && !/^you should say/i.test(lines[i]!)) {
    intro.push(lines[i]!);
    i += 1;
  }
  if (intro.length > 0) {
    blocks.push({ type: "intro", text: intro.join(" ") });
  }

  if (i < lines.length && /^you should say/i.test(lines[i]!)) {
    blocks.push({ type: "say", text: lines[i]! });
    i += 1;
    const bullets: string[] = [];
    let explainLine: string | null = null;
    while (i < lines.length && !/^and explain/i.test(lines[i]!)) {
      const line = lines[i]!;
      const embedded = line.match(/^(.+?)\s+and explain\s+(.+)$/i);
      if (embedded) {
        const bulletPart = embedded[1]!.trim();
        if (bulletPart) bullets.push(bulletPart);
        explainLine = `and explain ${embedded[2]!.trim()}`;
        i += 1;
        break;
      }
      bullets.push(line);
      i += 1;
    }
    if (bullets.length > 0) {
      blocks.push({ type: "bullets", items: bullets });
    }
    if (explainLine) {
      blocks.push({ type: "explain", text: explainLine });
    } else if (i < lines.length) {
      blocks.push({ type: "explain", text: lines[i]! });
      i += 1;
    }
  }

  while (i < lines.length) {
    blocks.push({ type: "line", text: lines[i]! });
    i += 1;
  }

  return blocks;
}

export function diaryPromptPlainText(prompt: DiaryPrompt): string {
  return (prompt.cueCardText ?? prompt.prompt).trim();
}

/** HTML body for the cue card (inside the diary prompt wrapper). */
export function formatDiaryCueCardBodyHtml(raw: string): string {
  const blocks = parseCueCardBlocks(raw);
  if (blocks.length === 0) {
    return `<p>${escapeDiaryHtml(raw.trim()).replace(/\n/g, "<br/>")}</p>`;
  }

  const parts: string[] = [];
  for (const block of blocks) {
    if (block.type === "intro" || block.type === "explain" || block.type === "line") {
      parts.push(`<p>${escapeDiaryHtml(block.text)}</p>`);
    } else if (block.type === "say") {
      parts.push(`<p><strong>${escapeDiaryHtml(block.text)}</strong></p>`);
    } else if (block.type === "bullets") {
      parts.push(
        `<ul>${block.items.map((item) => `<li>${escapeDiaryHtml(item)}</li>`).join("")}</ul>`,
      );
    }
  }
  return parts.join("");
}

export const DIARY_CUE_PROMPT_ATTR = 'data-diary-cue-prompt="1"';

export function diaryCamPromptWrapperHtml(inner: string): string {
  return `<div ${DIARY_CUE_PROMPT_ATTR}>${inner}</div>`;
}
