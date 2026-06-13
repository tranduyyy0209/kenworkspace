import type { DiaryContextTag } from "@/lib/diary-context";
import {
  diaryCamPromptWrapperHtml,
  formatDiaryCueCardBodyHtml,
} from "@/lib/diary-cue-card-format";
import { buildTierPrompts } from "@/lib/diary-prompts-build";
import {
  CONTEXT_PROMPTS_BULK,
  EXTRA_CASUAL_PROMPTS,
  EXTRA_DEEP_PROMPTS,
  EXTRA_EASY_PROMPTS,
  EXTRA_FUN_PROMPTS,
} from "@/lib/diary-prompts-data";

export type DiaryPromptTier = "easy" | "casual" | "deep" | "fun" | "context";

export type DiaryPrompt = {
  id: string;
  tier: DiaryPromptTier;
  prompt: string;
  hint: string;
  contextTag?: DiaryContextTag;
  /** Full Part 2 cue card (legacy Cam speaking entries). */
  cueCardText?: string;
  cam?: {
    setId: string;
    testId: string;
    questionId: string;
    topicLabel: string;
  };
};

const EASY: DiaryPrompt[] = [
  {
    id: "easy-annoyed",
    tier: "easy",
    prompt: "What annoyed you today—even something tiny?",
    hint: "One or two sentences is enough.",
  },
  {
    id: "easy-food",
    tier: "easy",
    prompt: "A food or drink you enjoyed recently. What made it good?",
    hint: "Name it, then one detail.",
  },
  {
    id: "easy-proud",
    tier: "easy",
    prompt: "Something small you are proud of from the last few days.",
    hint: "Nobody else has to agree it counts.",
  },
  {
    id: "easy-waste",
    tier: "easy",
    prompt: "What did you waste time on today?",
    hint: "No judgment—just notice.",
  },
  {
    id: "easy-rate",
    tier: "easy",
    prompt: "Rate today out of 10. Why that number?",
    hint: "Number first, then one reason.",
  },
  {
    id: "easy-younger",
    tier: "easy",
    prompt:
      "One thing your younger self would like about your life right now.",
    hint: "Past you → present you, one line.",
  },
  {
    id: "easy-best",
    tier: "easy",
    prompt: "Best moment today?",
    hint: "Even a 10-second moment counts.",
  },
  {
    id: "easy-worst",
    tier: "easy",
    prompt: "Worst moment today—or the most boring part?",
    hint: "Short is fine.",
  },
  {
    id: "easy-laugh",
    tier: "easy",
    prompt: "What made you laugh or smile recently?",
    hint: "Meme, person, mistake, anything.",
  },
  {
    id: "easy-tired",
    tier: "easy",
    prompt: "Are you tired, wired, or in-between? What caused it?",
    hint: "Body check-in, not an essay.",
  },
];

const CASUAL: DiaryPrompt[] = [
  {
    id: "casual-tomorrow",
    tier: "casual",
    prompt: "One thing you want to do tomorrow.",
    hint: "Keep it realistic.",
  },
  {
    id: "casual-listened",
    tier: "casual",
    prompt: "What did you listen to or watch lately? Liked it or not?",
    hint: "Song, podcast, video—your pick.",
  },
  {
    id: "casual-text",
    tier: "casual",
    prompt: "A text you wish you could send someone today (you do not have to send it).",
    hint: "Write the message here.",
  },
  {
    id: "casual-weather",
    tier: "casual",
    prompt: "How is the weather where you are, and does it match your mood?",
    hint: "Two sentences max if you want.",
  },
  {
    id: "casual-spend",
    tier: "casual",
    prompt: "Did you spend money on anything interesting this week?",
    hint: "Optional amount—focus on why.",
  },
  {
    id: "relationship-today",
    tier: "casual",
    prompt:
      "Who did you talk to today? One line about the conversation.",
    hint: "Name or role is enough.",
  },
  {
    id: "career-today",
    tier: "casual",
    prompt: "One thing from work or study today—good or bad.",
    hint: "Single event, not a full review.",
  },
];

const FUN: DiaryPrompt[] = [
  {
    id: "fun-movie",
    tier: "fun",
    prompt: "If today were a movie title, what would it be?",
    hint: "Title + one sentence why.",
  },
  {
    id: "fun-food-infinite",
    tier: "fun",
    prompt: "What would you eat right now if calories did not exist?",
    hint: "Be specific and greedy.",
  },
  {
    id: "fun-superpower",
    tier: "fun",
    prompt: "One superpower you want for exactly 24 hours. What would you do?",
    hint: "Silly answers welcome.",
  },
  {
    id: "fun-celebrity",
    tier: "fun",
    prompt: "Who would you invite to a lazy Sunday dinner and why?",
    hint: "Real or fictional.",
  },
  {
    id: "fun-emoji",
    tier: "fun",
    prompt: "Pick an emoji for today and defend your choice.",
    hint: "😅 counts as writing.",
  },
  {
    id: "fun-hot-take",
    tier: "fun",
    prompt: "A small hot take you have (food, apps, habits, anything).",
    hint: "Unpopular opinions only.",
  },
];

const DEEP: DiaryPrompt[] = [
  {
    id: "deep-conflict",
    tier: "deep",
    prompt:
      "A tension with someone lately—what happened, and what do you wish you had said?",
    hint: "Skip this if you are tired; pick an easy prompt instead.",
  },
  {
    id: "deep-decision",
    tier: "deep",
    prompt: "A decision you are postponing. What are you afraid of?",
    hint: "Honest > polished.",
  },
  {
    id: "deep-career",
    tier: "deep",
    prompt:
      "What part of work or study feels stuck? What would \"unstuck\" look like?",
    hint: "You can end without a solution.",
  },
  {
    id: "deep-relationship",
    tier: "deep",
    prompt:
      "Someone you care about but have not reached out to. Would you? Why or why not?",
    hint: "Thinking on paper, not sending yet.",
  },
  {
    id: "deep-change",
    tier: "deep",
    prompt: "What has changed in your life since last year that you notice most?",
    hint: "One change, a few sentences.",
  },
];

const EASY_MORE = buildTierPrompts(
  "easy",
  EXTRA_EASY_PROMPTS,
  "One or two sentences is enough.",
  "easy-x",
);

const CASUAL_MORE = buildTierPrompts(
  "casual",
  EXTRA_CASUAL_PROMPTS,
  "Keep it light—no essay needed.",
  "casual-x",
);

const FUN_MORE = buildTierPrompts(
  "fun",
  EXTRA_FUN_PROMPTS,
  "Silly answers welcome.",
  "fun-x",
);

const DEEP_MORE = buildTierPrompts(
  "deep",
  EXTRA_DEEP_PROMPTS,
  "Honest > polished. Skip if you are tired.",
  "deep-x",
);

export const DIARY_PROMPTS: DiaryPrompt[] = [
  ...EASY,
  ...EASY_MORE,
  ...CASUAL,
  ...CASUAL_MORE,
  ...FUN,
  ...FUN_MORE,
  ...DEEP,
  ...DEEP_MORE,
  ...CONTEXT_PROMPTS_BULK,
];

const TIER_LABEL: Record<DiaryPromptTier, string> = {
  easy: "Quick",
  casual: "Casual",
  deep: "Reflect",
  fun: "Fun",
  context: "For you",
};

export function diaryPromptTierLabel(tier: DiaryPromptTier): string {
  return TIER_LABEL[tier];
}

function hashYmd(ymd: string): number {
  let h = 2166136261;
  for (let i = 0; i < ymd.length; i++) {
    h ^= ymd.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pickFromPool(pool: DiaryPrompt[], seed: number): DiaryPrompt {
  if (pool.length === 0) return DIARY_PROMPTS[0]!;
  return pool[seed % pool.length]!;
}

function tierForDailyRoll(roll: number): DiaryPromptTier {
  if (roll < 38) return "easy";
  if (roll < 68) return "casual";
  if (roll < 83) return "fun";
  if (roll < 93) return "deep";
  return "context";
}

function contextualPool(contextTags: DiaryContextTag[]): DiaryPrompt[] {
  const tag = contextTags[0];
  if (!tag) return [];
  return DIARY_PROMPTS.filter((p) => p.contextTag === tag);
}

function poolForTier(
  tier: DiaryPromptTier,
  contextTags: DiaryContextTag[],
): DiaryPrompt[] {
  if (tier === "context") {
    const tagged = contextualPool(contextTags);
    if (tagged.length > 0) return tagged;
    return DIARY_PROMPTS.filter((p) => p.tier === "easy");
  }
  return DIARY_PROMPTS.filter((p) => p.tier === tier);
}

export function getDiaryPromptForDate(
  ymd: string,
  contextTags: DiaryContextTag[] = [],
): DiaryPrompt {
  const h = hashYmd(ymd);
  const tagged = contextualPool(contextTags);
  if (tagged.length > 0) {
    return pickFromPool(tagged, h);
  }
  const roll = h % 100;
  let tier = tierForDailyRoll(roll);
  let pool = poolForTier(tier, contextTags);
  if (pool.length === 0) {
    tier = "easy";
    pool = poolForTier("easy", contextTags);
  }
  return pickFromPool(pool, h);
}

export type ShufflePromptOptions = {
  excludeId?: string;
  contextTags?: DiaryContextTag[];
  /** Favor easy prompts when user taps "another idea" */
  preferLight?: boolean;
};

export function getAnotherDiaryPrompt(
  options: ShufflePromptOptions = {},
): DiaryPrompt {
  const { excludeId, contextTags = [], preferLight = true } = options;
  const tagged = contextualPool(contextTags).filter((p) => p.id !== excludeId);
  if (tagged.length > 0) {
    return tagged[Math.floor(Math.random() * tagged.length)]!;
  }
  const roll = Math.floor(Math.random() * 100);
  let tier: DiaryPromptTier;
  if (preferLight) {
    if (roll < 45) tier = "easy";
    else if (roll < 75) tier = "casual";
    else if (roll < 90) tier = "fun";
    else if (roll < 97) tier = "context";
    else tier = "deep";
  } else {
    tier = tierForDailyRoll(roll);
  }
  let pool = poolForTier(tier, contextTags).filter((p) => p.id !== excludeId);
  if (pool.length === 0) {
    pool = DIARY_PROMPTS.filter((p) => p.id !== excludeId);
  }
  const idx = Math.floor(Math.random() * pool.length);
  return pool[idx] ?? DIARY_PROMPTS[0]!;
}

function escapeDiaryHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function diaryPromptToStarterHtml(prompt: DiaryPrompt): string {
  const cue = (prompt.cueCardText ?? prompt.prompt).trim();
  if (prompt.cam) {
    const header = escapeDiaryHtml(
      `IELTS Cam Speaking · Part 2 · ${prompt.cam.topicLabel}`,
    );
    const inner = `<p><strong>${header}</strong></p>${formatDiaryCueCardBodyHtml(cue)}`;
    return diaryCamPromptWrapperHtml(inner);
  }
  const escaped = escapeDiaryHtml(cue).replace(/\n/g, "<br/>");
  return `<p><strong>Prompt:</strong> ${escaped}</p>`;
}

const DIARY_CAM_PROMPT_BLOCK_RE =
  /<div[^>]*data-diary-cue-prompt="1"[^>]*>[\s\S]*?<\/div>/i;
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
  const camMatch = trimmed.match(DIARY_CAM_PROMPT_BLOCK_RE);
  const legacyMatch = trimmed.match(DIARY_PROMPT_BLOCK_RE);
  const match = camMatch ?? legacyMatch;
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

/** Prompt question always first; existing prompt block (if any) is replaced. */
export function insertDiaryPromptAtTop(html: string, prompt: DiaryPrompt): string {
  const { restHtml } = splitDiaryPromptBlock(html);
  return composeDiaryBody({
    promptHtml: diaryPromptToStarterHtml(prompt),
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
