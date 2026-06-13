export type TranscriptSpeakerSide = "male" | "female" | "narrator";
export type TranscriptLayoutMode = "dialogue" | "monologue";

const FEMALE_SPEAKERS = new Set([
  "woman",
  "andrea",
  "tamara",
  "olivia",
  "heather",
  "sandra",
  "interviewer",
  "caroline",
  "sophie",
  "anna",
  "maria",
  "lisa",
  "sarah",
  "emily",
  "kate",
  "lucy",
]);

const MALE_SPEAKERS = new Set([
  "man",
  "john",
  "dev",
  "jim",
  "tom",
  "travel agent",
  "professor",
  "victor",
  "carl",
  "martin",
  "roger",
  "andrew",
  "peter",
  "david",
  "mike",
  "james",
  "paul",
  "mark",
  "steve",
  "ben",
  "dan",
  "chris",
  "nick",
  "simon",
  "tony",
  "kevin",
  "brian",
  "eric",
  "gary",
  "ken",
]);

type ParsedParagraph = {
  index: number;
  innerHtml: string;
  plain: string;
  bodyHtml: string;
  speaker: string | null;
  side: TranscriptSpeakerSide | null;
  isSeparator: boolean;
};

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isSeparatorText(text: string): boolean {
  const t = text.replace(/\s/g, "");
  return t.length >= 3 && /^[-—–]+$/.test(t);
}

function inferSpeakerSide(label: string): TranscriptSpeakerSide {
  const norm = label.trim().toLowerCase();
  if (FEMALE_SPEAKERS.has(norm) || /\bwoman\b/.test(norm)) return "female";
  if (MALE_SPEAKERS.has(norm) || /\bman\b/.test(norm)) return "male";
  return "male";
}

function avatarLetter(label: string, side: TranscriptSpeakerSide): string {
  const clean = label.trim();
  if (!clean) return side === "female" ? "F" : "M";
  return clean.charAt(0).toUpperCase();
}

function parseSpeakerFromParagraph(
  innerHtml: string,
  plain: string,
): { speaker: string; bodyHtml: string; side: TranscriptSpeakerSide } | null {
  if (!plain || isSeparatorText(plain)) return null;

  const strongMatch = innerHtml.match(/^<strong[^>]*>([^<]+)<\/strong>\s*/i);
  if (strongMatch?.[1]) {
    const speaker = strongMatch[1].trim();
    const bodyHtml = innerHtml.slice(strongMatch[0].length).trim();
    return { speaker, bodyHtml, side: inferSpeakerSide(speaker) };
  }

  const colonMatch = plain.match(/^([A-Za-z][A-Za-z\s]{0,28}):\s*(.*)$/);
  if (colonMatch?.[1]) {
    const speaker = colonMatch[1].trim();
    const prefixIdx = innerHtml.search(
      new RegExp(`^\\s*${speaker}\\s*:`, "i"),
    );
    const bodyHtml =
      prefixIdx >= 0
        ? innerHtml
            .slice(prefixIdx)
            .replace(new RegExp(`^\\s*${speaker}\\s*:\\s*`, "i"), "")
            .trim()
        : innerHtml;
    return { speaker, bodyHtml, side: inferSpeakerSide(speaker) };
  }

  return null;
}

function extractMonologueSpeaker(plain: string): string {
  const named = plain.match(/\bMy name(?:'s| is)\s+([^.,]+)/i);
  if (named?.[1]) return named[1].trim();
  const im = plain.match(/\bI'm\s+([^.,]+)/i);
  if (im?.[1]) return im[1].trim();
  const iAm = plain.match(/\bI am\s+([^.,]+)/i);
  if (iAm?.[1]) return iAm[1].trim();
  return "Speaker";
}

function parseParagraphs(container: HTMLElement): ParsedParagraph[] {
  return [...container.querySelectorAll("p")]
    .filter((p) => !p.closest(".transcript-chat-turn, .transcript-monologue-block"))
    .map((p, index) => {
      const innerHtml = p.innerHTML;
      const plain = stripTags(innerHtml);
      const parsed = parseSpeakerFromParagraph(innerHtml, plain);
      return {
        index,
        innerHtml,
        plain,
        speaker: parsed?.speaker ?? null,
        side: parsed?.side ?? null,
        isSeparator: isSeparatorText(plain),
        bodyHtml: parsed?.bodyHtml ?? innerHtml,
      };
    });
}

function buildSeparator(): HTMLElement {
  const sep = document.createElement("div");
  sep.className = "transcript-chat-separator";
  sep.innerHTML = '<hr class="transcript-chat-separator-line" />';
  return sep;
}

function buildMonologueBlock(
  paragraphs: ParsedParagraph[],
  speakerLabel: string,
): HTMLElement {
  const block = document.createElement("div");
  block.className = "transcript-monologue-block";

  const header = document.createElement("div");
  header.className = "transcript-monologue-header";

  const avatar = document.createElement("span");
  avatar.className = "transcript-monologue-avatar";
  avatar.setAttribute("aria-hidden", "true");
  avatar.textContent = avatarLetter(speakerLabel, "narrator");

  const speaker = document.createElement("span");
  speaker.className = "transcript-monologue-speaker";
  speaker.textContent = speakerLabel;

  header.append(avatar, speaker);

  const body = document.createElement("div");
  body.className = "transcript-monologue-body";

  for (const para of paragraphs) {
    const p = document.createElement("p");
    p.className = "transcript-monologue-p";
    p.setAttribute("data-paragraph-index", String(para.index));
    p.innerHTML = para.bodyHtml;
    body.appendChild(p);
  }

  block.append(header, body);
  return block;
}

function applyMonologueLayout(container: HTMLElement): void {
  if (container.querySelector(".transcript-monologue-thread")) return;

  const paragraphs = parseParagraphs(container);
  if (!paragraphs.length) return;

  const parent = paragraphs[0]
    ? container.querySelector("p")?.parentElement ?? container
    : container;

  const thread = document.createElement("div");
  thread.className = "transcript-monologue-thread";

  let section: ParsedParagraph[] = [];

  const flushSection = () => {
    if (!section.length) return;
    const speaker = extractMonologueSpeaker(section[0]!.plain);
    thread.appendChild(buildMonologueBlock(section, speaker));
    section = [];
  };

  for (const para of paragraphs) {
    if (para.isSeparator) {
      flushSection();
      thread.appendChild(buildSeparator());
      continue;
    }
    section.push(para);
  }
  flushSection();

  container.querySelectorAll("p").forEach((p) => {
    if (!p.closest(".transcript-chat-turn, .transcript-monologue-block")) p.remove();
  });
  parent.appendChild(thread);
}

type DialogueGroup = {
  speaker: string;
  side: TranscriptSpeakerSide;
  paragraphs: ParsedParagraph[];
};

function buildDialogueTurn(group: DialogueGroup): HTMLElement {
  const turn = document.createElement("div");
  turn.className = `transcript-chat-turn transcript-chat-turn--${group.side}`;

  const meta = document.createElement("div");
  meta.className = "transcript-chat-meta";

  const avatar = document.createElement("span");
  avatar.className = `transcript-chat-avatar transcript-chat-avatar--${group.side}`;
  avatar.setAttribute("aria-hidden", "true");
  avatar.textContent = avatarLetter(group.speaker, group.side);

  const speaker = document.createElement("span");
  speaker.className = "transcript-chat-speaker";
  speaker.textContent = group.speaker;

  meta.append(avatar, speaker);

  const bubble = document.createElement("div");
  bubble.className = "transcript-chat-bubble";

  for (const para of group.paragraphs) {
    const line = document.createElement("p");
    line.className = "transcript-chat-line";
    line.setAttribute("data-paragraph-index", String(para.index));
    line.innerHTML = para.bodyHtml;
    bubble.appendChild(line);
  }

  turn.append(meta, bubble);
  return turn;
}

function applyDialogueLayout(container: HTMLElement): void {
  if (container.querySelector(".transcript-chat-thread")) return;

  const raw = parseParagraphs(container);
  if (!raw.length) return;

  const parent = container.querySelector("p")?.parentElement ?? container;
  const thread = document.createElement("div");
  thread.className = "transcript-chat-thread";

  let lastSpeaker: string | null = null;
  let lastSide: TranscriptSpeakerSide = "male";
  const groups: DialogueGroup[] = [];

  for (const para of raw) {
    if (para.isSeparator) {
      groups.push({
        speaker: "__separator__",
        side: "narrator",
        paragraphs: [],
      });
      continue;
    }

    const speaker: string = para.speaker ?? lastSpeaker ?? "Speaker";
    const side: TranscriptSpeakerSide = para.side ?? lastSide;
    lastSpeaker = speaker;
    lastSide = side;

    const prev = groups[groups.length - 1];
    if (prev && prev.speaker === speaker && prev.speaker !== "__separator__") {
      prev.paragraphs.push(para);
      continue;
    }

    groups.push({ speaker, side, paragraphs: [para] });
  }

  for (const group of groups) {
    if (group.speaker === "__separator__") {
      thread.appendChild(buildSeparator());
      continue;
    }
    thread.appendChild(buildDialogueTurn(group));
  }

  container.querySelectorAll("p").forEach((p) => {
    if (!p.closest(".transcript-chat-turn, .transcript-monologue-block")) p.remove();
  });
  parent.appendChild(thread);
}

export function transcriptLayoutModeForPart(part: number): TranscriptLayoutMode {
  return part === 1 || part === 3 ? "dialogue" : "monologue";
}

/** Part 1/3: two-speaker chat. Part 2/4: single-speaker monologue blocks. */
export function applyTranscriptChatLayout(
  container: HTMLElement,
  part: number,
): void {
  const mode = transcriptLayoutModeForPart(part);
  if (mode === "monologue") {
    applyMonologueLayout(container);
  } else {
    applyDialogueLayout(container);
  }
}
