import type { DiaryChatMessage } from "@/lib/diary-chat/shared";
import { appLocalDateYmd } from "@/lib/app-timezone";

/**
 * Reads a diary chat out of the file where Claude Code keeps a session
 * (~/.claude/projects/<folder>/<session>.jsonl), for the /diary command.
 */

type Block = { type?: string; text?: string; name?: string; input?: { command?: unknown } };
type Line = {
  type?: string;
  subtype?: string;
  uuid?: string;
  parentUuid?: string | null;
  logicalParentUuid?: string | null;
  isSidechain?: boolean;
  isMeta?: boolean;
  isCompactSummary?: boolean;
  timestamp?: string;
  origin?: { kind?: string } | null;
  message?: { content?: string | Block[]; stop_reason?: string | null };
  attachment?: { type?: string; prompt?: string | Block[]; origin?: { kind?: string } | null; timestamp?: string };
};

type Event =
  | { kind: "start"; at: string }
  /** "/diary done": the answer to it (the mistakes) is not part of the talk. */
  | { kind: "end"; at: string }
  /** `draft`: said on the way to a tool call, not the reply itself. */
  | { kind: "user" | "assistant"; at: string; text: string; draft?: boolean };

export type DiaryTalk = { date: string; messages: DiaryChatMessage[] };

/** A talk left open and picked up on another day after this long is a new one. */
const NEW_TALK_GAP_MS = 4 * 60 * 60_000;

const START_CALL = /diary\.sh["']?\s+start\b/;

function parseLines(jsonl: string): Line[] {
  const lines: Line[] = [];
  const seen = new Set<string>();
  for (const raw of jsonl.split("\n")) {
    if (!raw.trim()) continue;
    let line: Line;
    try {
      line = JSON.parse(raw) as Line;
    } catch {
      continue; // still being written
    }
    if (!line.uuid || line.isSidechain || seen.has(line.uuid)) continue;
    seen.add(line.uuid);
    lines.push(line);
  }
  return lines;
}

/**
 * Without the messages they went back on (edited, or rewound): those hang off the
 * conversation as a side branch. A summary can cut the file into separate pieces;
 * in each piece the last line leads back through what was really said.
 */
function withoutRewound(lines: Line[]): Line[] {
  const byId = new Map(lines.map((l) => [l.uuid!, l]));
  const kept = new Map<string, boolean>();
  for (const line of lines.toReversed()) {
    const path = new Set<string>();
    let l: Line | undefined = line;
    while (l && !kept.has(l.uuid!) && !path.has(l.uuid!)) {
      path.add(l.uuid!);
      l = byId.get(l.parentUuid ?? l.logicalParentUuid ?? "");
    }
    // Joins something already placed: a side branch. Reaches a beginning: a piece of its own.
    const joins = l !== undefined && kept.has(l.uuid!);
    for (const id of path) kept.set(id, !joins);
  }
  return lines.filter((l) => kept.get(l.uuid!));
}

/** The word count shown under each reply, on a line of its own: "[84/150]". */
export function countLine(inChat: number, today: number, goal: number): string {
  const total = `${today}/${goal}${today >= goal ? " ✓" : ""}`;
  return today === inChat ? `[${total}]` : `[this chat ${inChat} · today ${total}]`;
}
const COUNT_LINE = /\s*^\s*\[(?:this chat \d+ · today )?\d+\/\d+(?: ✓)?\]\s*$/m;

function plainText(content: string | Block[] | undefined): string {
  const text =
    typeof content === "string"
      ? content
      : (content ?? []).flatMap((b) => (b.type === "text" && b.text ? [b.text] : [])).join("\n");
  return text
    .replace(/<system-reminder\b[\s\S]*?<\/system-reminder[^>]*>/g, "")
    .replace(/<\/?pasted_content\b[^>]*>/g, "")
    .replace(/\[Image #\d+\]/g, "")
    .trim();
}

function toEvents(lines: Line[], command: string): Event[] {
  const events: Event[] = [];
  const human = (content: string | Block[] | undefined, at: string, typed: boolean) => {
    const raw = typeof content === "string" ? content : (content ?? []).map((b) => b.text ?? "").join("\n");
    const name = /<command-name>\/?([^<]*)<\/command-name>/.exec(raw)?.[1]?.trim();
    const text = name ? (/<command-args>([\s\S]*?)<\/command-args>/.exec(raw)?.[1] ?? "").trim() : plainText(content);
    const typedCommand = name ?? /^\/([\w:-]+)(?=\s|$)/.exec(text)?.[1];
    if (typedCommand) {
      if (typedCommand !== command) return;
      const args = (name ? text : text.slice(typedCommand.length + 1)).trim();
      if (/^(done|xong)\b/i.test(args)) return void events.push({ kind: "end", at });
      events.push({ kind: "start", at });
      if (args) events.push({ kind: "user", at, text: args });
      return;
    }
    if (typed && text) events.push({ kind: "user", at, text });
  };

  for (const l of lines) {
    const at = l.timestamp ?? "";
    if (l.type === "attachment" && l.attachment?.type === "queued_command") {
      // Sent while the reply before it was still being written.
      human(l.attachment.prompt, l.attachment.timestamp ?? at, l.attachment.origin?.kind === "human");
    } else if (l.type === "user" && !l.isCompactSummary) {
      const c = l.message?.content;
      if (Array.isArray(c) && c.some((b) => b.type === "tool_result")) continue;
      if (l.isMeta) continue;
      human(c, at, l.origin?.kind === "human");
    } else if (l.type === "assistant" && Array.isArray(l.message?.content)) {
      for (const b of l.message.content) {
        if (b.type === "text" && b.text?.trim()) {
          events.push({ kind: "assistant", at, text: b.text.replace(COUNT_LINE, "").trim(), draft: l.message.stop_reason === "tool_use" });
        }
        if (b.type === "tool_use" && typeof b.input?.command === "string" && START_CALL.test(b.input.command)) {
          events.push({ kind: "start", at });
        }
      }
    }
  }
  return events;
}

/** One bubble per turn: their messages stay apart, the reply is one text without the talk around tool calls. */
function toMessages(events: Event[]): DiaryChatMessage[] {
  const out: DiaryChatMessage[] = [];
  let replies: Extract<Event, { kind: "user" | "assistant" }>[] = [];
  let ended = false;
  const flush = () => {
    const final = replies.filter((r) => !r.draft);
    const keep = final.length ? final : replies;
    if (keep.length) {
      out.push({ role: "assistant", text: keep.map((r) => r.text).join("\n\n"), at: keep[0]!.at });
    }
    replies = [];
  };
  for (const e of events) {
    if (e.kind === "assistant" && !ended) replies.push(e);
    if (e.kind === "end") ended = true;
    if (e.kind === "user") {
      ended = false;
      flush();
      out.push({ role: "user", text: e.text, at: e.at });
    }
  }
  flush();
  return out;
}

function splitByDay(messages: DiaryChatMessage[]): DiaryChatMessage[][] {
  const parts: DiaryChatMessage[][] = [];
  for (const m of messages) {
    const last = parts.at(-1)?.at(-1);
    const newDay =
      last &&
      appLocalDateYmd(new Date(last.at)) !== appLocalDateYmd(new Date(m.at)) &&
      Date.parse(m.at) - Date.parse(last.at) >= NEW_TALK_GAP_MS;
    if (!last || newDay) parts.push([m]);
    else parts.at(-1)!.push(m);
  }
  return parts;
}

/** The diary talks of a session, oldest first. */
export function readDiaryTalks(jsonl: string, command = "diary"): DiaryTalk[] {
  const parts: Event[][] = [];
  for (const e of toEvents(withoutRewound(parseLines(jsonl)), command)) {
    const cur = parts.at(-1);
    // The command and the script it runs both mark the start of the same talk.
    if (e.kind === "start") {
      if (!cur || cur.some((x) => x.kind === "end" || (x.kind === "assistant" && !x.draft))) parts.push([]);
    } else cur?.push(e);
  }
  return parts
    .flatMap((said) => splitByDay(toMessages(said)))
    .map((messages) => ({ date: appLocalDateYmd(new Date(messages[0]!.at)), messages }));
}
