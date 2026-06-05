"use client";

import {
  diaryPromptPlainText,
  parseCueCardBlocks,
  type CueCardBlock,
} from "@/lib/diary-cue-card-format";
import type { DiaryPrompt } from "@/lib/diary-prompts";

const BODY_CLASS =
  "text-sm leading-relaxed text-zinc-800 dark:text-zinc-200 space-y-2";

function BlockView({ block }: { block: CueCardBlock }) {
  if (block.type === "intro" || block.type === "explain" || block.type === "line") {
    return <p className="leading-relaxed">{block.text}</p>;
  }
  if (block.type === "say") {
    return (
      <p>
        <strong className="font-semibold text-zinc-900 dark:text-zinc-100">
          {block.text}
        </strong>
      </p>
    );
  }
  return (
    <ul className="list-disc space-y-1 pl-5 marker:text-amber-700 dark:marker:text-amber-400">
      {block.items.map((item) => (
        <li key={item} className="leading-relaxed">
          {item}
        </li>
      ))}
    </ul>
  );
}

export function DiaryCueCardPrompt({
  prompt,
  className = "",
}: {
  prompt: DiaryPrompt;
  className?: string;
}) {
  const text = diaryPromptPlainText(prompt);
  const blocks = parseCueCardBlocks(text);

  if (blocks.length === 0) {
    return (
      <p className={`whitespace-pre-wrap ${BODY_CLASS} ${className}`.trim()}>
        {text}
      </p>
    );
  }

  return (
    <div className={`${BODY_CLASS} ${className}`.trim()}>
      {blocks.map((block, i) => (
        <BlockView key={`${block.type}-${i}`} block={block} />
      ))}
    </div>
  );
}
