/**
 * The /diary command of Claude Code: a diary chat in the terminal, kept in the Diary.
 *
 *   start  --user U                         what to know before the chat (recent days, notes)
 *   search --user U word…                   older days about something
 *   save   --user U --session ID [--dry-run]  stores the chat; JSON on stdin (see saveInput)
 *   count  --user U --session ID            the words so far, as one line
 *   hook   --user U                         the same for Claude Code's UserPromptSubmit (its JSON on stdin)
 *   skip   --user U --session ID            leaves a message out for good; how it starts on stdin
 *
 * No AI is called here. Private notes stay in ~/.claude/diary/<user>/.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { loadProjectEnv } from "./load-env";
import { addCalendarDaysYmd, appLocalDateYmd } from "@/lib/app-timezone";
import { resolveCounterTaskThreshold } from "@/lib/daily-task-counter-tasks";
import { syncCounterTaskCompletion } from "@/lib/daily-task-counter-completion";
import { chatWordsOn, countChatWords, type DiaryChat, type DiaryChatMessage } from "@/lib/diary-chat/shared";
import { diaryHtmlToCheckText } from "@/lib/diary-check-text";
import { countLine, readDiaryTalks, type DiaryTalk } from "@/lib/diary-cli/transcript";
import { locatePhrase, normalizePhrase } from "@/lib/diary-mistakes/shared";
import { buildDiaryTitledEntry, formatDiaryDefaultTitle, isDefaultDiaryTitle } from "@/lib/diary-note-utils";
import { DIARY_WORD_GOAL, countDiaryGoalWords } from "@/lib/diary-stats";

const RECENT_DAYS = 14;
const RECENT_CHARS = 30_000;
const DAY_CHARS = 5_000;
const ABOUT_MAX = 4_000;
const CLAUDE_DIR = process.env.CLAUDE_CONFIG_DIR?.trim() || join(homedir(), ".claude");

/** A message for Claude to act on, not a crash. */
class Stop extends Error {}

const saveInput = z.object({
  topic: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(60),
  fixes: z
    .array(z.object({ wrote: z.string().min(1).max(200), better: z.string().min(1).max(300), why: z.string().max(400) }))
    .max(5),
  /** The notes about them, whole and rewritten; left out = unchanged. */
  about: z.string().trim().min(1).max(ABOUT_MAX).optional(),
  /** They asked for this title in so many words: it replaces the one the day has. */
  title_asked: z.boolean().default(false),
  /** Their last message only asked to stop ("done", "xong"): leave it out. */
  drop_last: z.boolean().default(false),
  /** Already saved, then they went on: add what came after. */
  add_more: z.boolean().default(false),
});

type ChatRow = {
  id: string;
  chat_date: string;
  topic: string;
  messages: DiaryChatMessage[];
  review: DiaryChat["review"];
  updated_at: string;
};
type PageRow = { id: string; diary_date: string; title: string | null; body: string | null };

type Ctx = { db: SupabaseClient; userId: string; dir: string };

function must<T>({ data, error }: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (error) throw new Error(error.message);
  return data as NonNullable<T>;
}

async function open(username: string): Promise<Ctx> {
  loadProjectEnv(resolve(dirname(fileURLToPath(import.meta.url)), ".."));
  // Reads the keys when it is loaded: only after the line above.
  const { getSupabaseServiceClient } = await import("@/lib/supabase-server");
  const db = getSupabaseServiceClient();
  if (!db) throw new Stop("The database keys are missing from .env in the project folder.");
  const { data, error } = await db.from("auth_users").select("id").eq("username", username).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Stop(`No user called ${username}.`);
  const dir = join(CLAUDE_DIR, "diary", username.replace(/[^\w-]/g, "_"));
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  return { db, userId: data.id as string, dir };
}

const readIf = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : "");
const writePrivate = (path: string, text: string) => writeFileSync(path, text, { mode: 0o600 });
const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text);

async function loadDiary({ db, userId }: Ctx, since: string) {
  const [pages, chats] = await Promise.all([
    db
      .from("notes")
      .select("id,diary_date,title,body")
      .eq("user_id", userId)
      .eq("note_type", "diary")
      .gte("diary_date", since)
      .order("diary_date", { ascending: false })
      .limit(1000),
    db
      .from("diary_chats")
      .select("id,chat_date,topic,messages,review,updated_at")
      .eq("user_id", userId)
      .gte("chat_date", since)
      .order("created_at", { ascending: true })
      .limit(1000),
  ]);
  return { pages: must(pages) as PageRow[], chats: must(chats) as ChatRow[] };
}

/** One day as text: the page, then its chats, both sides. */
function dayText(page: PageRow | undefined, chats: ChatRow[]): string {
  const written = diaryHtmlToCheckText(page?.body ?? "");
  return [
    written ? `WROTE: ${written}` : "",
    ...chats.map((c) =>
      [`CHAT about ${c.topic}`, ...c.messages.map((m) => `${m.role === "user" ? "THEM" : "YOU"}: ${m.text}`)].join("\n"),
    ),
  ]
    .filter(Boolean)
    .join("\n");
}

function groupDays({ pages, chats }: { pages: PageRow[]; chats: ChatRow[] }) {
  const dates = [...new Set([...pages.map((p) => p.diary_date), ...chats.map((c) => c.chat_date)])].sort().reverse();
  return dates
    .map((date) => {
      const page = pages.find((p) => p.diary_date === date);
      return { date, title: page?.title ?? "", text: dayText(page, chats.filter((c) => c.chat_date === date)) };
    })
    .filter((d) => d.text);
}

async function start(ctx: Ctx) {
  const today = appLocalDateYmd();
  const days = groupDays(await loadDiary(ctx, addCalendarDaysYmd(today, -RECENT_DAYS)));
  const time = new Date().toLocaleString("en-GB", { timeZone: "Asia/Ho_Chi_Minh", weekday: "long", hour: "2-digit", minute: "2-digit" });
  let room = RECENT_CHARS;
  const shown = days.flatMap((d) => {
    const text = clip(d.text, Math.min(DAY_CHARS, room));
    if (room < 200) return [];
    room -= text.length;
    return [`### ${d.date}${d.date === today ? " (today)" : ""} ${d.title}\n${text}`];
  });
  console.log(
    [
      `NOW: ${time}, ${today} (Vietnam)`,
      `\n## NOTES ABOUT THEM\n${readIf(join(ctx.dir, "about.md")).trim() || "(none yet)"}`,
      `\n## LAST ${RECENT_DAYS} DAYS, newest first\n${shown.join("\n\n") || "(nothing written)"}`,
    ].join("\n"),
  );
}

async function search(ctx: Ctx, words: string[]) {
  const wanted = words.flatMap((w) => w.toLowerCase().split(/\s+/)).filter(Boolean);
  if (!wanted.length) throw new Stop("Say what to look for.");
  const hits = groupDays(await loadDiary(ctx, "2000-01-01"))
    .map((d) => {
      const low = `${d.title}\n${d.text}`.toLowerCase();
      return { ...d, low, score: wanted.filter((w) => low.includes(w)).length };
    })
    .filter((d) => d.score)
    .sort((a, b) => b.score - a.score || b.date.localeCompare(a.date))
    .slice(0, 6);
  if (!hits.length) return console.log("Nothing in the Diary about that.");
  for (const d of hits) {
    const at = Math.min(...wanted.map((w) => d.text.toLowerCase().indexOf(w)).filter((i) => i >= 0), d.text.length);
    const from = Math.max(0, (at === d.text.length ? 0 : at) - 400);
    console.log(`### ${d.date} ${d.title}\n${from ? "…" : ""}${clip(d.text.slice(from), 1_200)}\n`);
  }
}

// ─── Saving ──────────────────────────────────────────────────────────────────

function transcriptOf(session: string): string {
  if (!/^[\w-]+$/.test(session)) throw new Stop("That is not a session id.");
  const root = join(CLAUDE_DIR, "projects");
  const path = (existsSync(root) ? readdirSync(root) : [])
    .map((folder) => join(root, folder, `${session}.jsonl`))
    .find((p) => existsSync(p));
  if (!path) throw new Stop(`Claude Code's file for session ${session} was not found.`);
  return readFileSync(path, "utf8");
}

/** The same talk always gets the same id, so saving again updates it. */
function talkId(userId: string, talk: DiaryTalk): string {
  const h = createHash("sha256").update(`${userId}|${talk.messages[0]!.at}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** What is already stored, plus what is new. */
function merge(stored: DiaryChatMessage[], more: DiaryChatMessage[]): DiaryChatMessage[] {
  const key = (m: DiaryChatMessage) => `${m.role}|${m.at}`;
  const have = new Set(stored.map(key));
  return [...stored, ...more.filter((m) => !have.has(key(m)))].sort((a, b) => a.at.localeCompare(b.at));
}

/** Text without case, marks and spacing, to find a message by how it starts. */
const loose = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** `until`: the same words written again later are not left out. */
type Skipped = { start: string; until: string };

const skippedPath = (ctx: Ctx) => join(ctx.dir, "skipped.json");
const readSkipped = (ctx: Ctx) => JSON.parse(readIf(skippedPath(ctx)) || "{}") as Record<string, Skipped[]>;

/** The talks of a session with their ids, without the messages left out (and the replies to them). */
function talksOf(ctx: Ctx, session: string): (DiaryTalk & { id: string })[] {
  const skipped = readSkipped(ctx)[session] ?? [];
  return readDiaryTalks(transcriptOf(session))
    .map((talk) => {
      let out = false;
      const messages = talk.messages.filter((m) => {
        if (m.role === "user") out = skipped.some((s) => m.at <= s.until && loose(m.text).startsWith(s.start));
        return !out;
      });
      return { ...talk, id: talkId(ctx.userId, talk), messages };
    })
    .filter((t) => t.messages.length);
}

function skip(ctx: Ctx, session: string, start: string) {
  const wanted = loose(start);
  if (wanted.length < 8) throw new Stop("Give at least the first few words of the message.");
  const hits = readDiaryTalks(transcriptOf(session))
    .flatMap((t) => t.messages)
    .filter((m) => m.role === "user" && loose(m.text).startsWith(wanted)).length;
  if (!hits) throw new Stop("No message in the diary chat starts like that. Nothing was left out.");
  const all = readSkipped(ctx);
  all[session] = [...(all[session] ?? []), { start: wanted, until: new Date().toISOString() }];
  writePrivate(skippedPath(ctx), JSON.stringify(all));
  console.log(`Left out of the diary: ${hits} message(s) and the replies.`);
}

/** The words so far as one line; "" outside a diary chat. `prompt`: just sent, maybe not in the file yet. */
async function count(ctx: Ctx, session: string, prompt = ""): Promise<string> {
  const talk = talksOf(ctx, session).at(-1);
  if (!talk) return "";
  const messages = [...talk.messages];
  if (prompt && messages.at(-1)?.text !== prompt) {
    messages.push({ role: "user", text: prompt, at: new Date().toISOString() });
  }
  const today = appLocalDateYmd();
  const { pages, chats } = await loadDiary(ctx, addCalendarDaysYmd(today, -7));
  // This chat may be saved already: what the app added to it counts too, nothing twice.
  const saved = chats.find((c) => c.id === talk.id);
  const now = { id: talk.id, chat_date: talk.date, messages: saved ? merge(saved.messages, messages) : messages };
  const all = [...chats.filter((c) => c.id !== talk.id), now].map((c) => ({ ...c, date: c.chat_date }) as unknown as DiaryChat);
  const total = countDiaryGoalWords(pages.find((p) => p.diary_date === today)?.body ?? "") + chatWordsOn(all, today);
  return countLine(ownWords(now.messages), total, DIARY_WORD_GOAL);
}

/** Runs on every message they send: never in the way when something fails. */
async function hook(username: string, rawInput: string) {
  try {
    const input = JSON.parse(rawInput) as { session_id?: string; prompt?: string };
    const prompt = (input.prompt ?? "").replace(/\[Image #\d+\]/g, "").trim();
    if (!input.session_id || !prompt || prompt.startsWith("/")) return;
    const line = await count(await open(username), input.session_id, prompt);
    if (!line) return;
    const additionalContext = `WORD COUNT for the diary chat: end your reply with this line alone, exactly: ${line}`;
    console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext } }));
  } catch {
    /* no count this time */
  }
}

const ownWords = (messages: DiaryChatMessage[]) =>
  messages.reduce((n, m) => n + (m.role === "user" ? countChatWords(m.text) : 0), 0);

async function storeTalk(
  { db, userId }: Ctx,
  id: string,
  date: string,
  old: ChatRow | null,
  patch: Pick<ChatRow, "topic" | "messages" | "review">,
) {
  const now = new Date().toISOString();
  if (!old) {
    must(
      await db
        .from("diary_chats")
        .insert({ id, user_id: userId, chat_date: date, created_at: patch.messages[0]!.at, updated_at: now, ...patch })
        .select("id")
        .single(),
    );
    return;
  }
  const { data, error } = await db
    .from("diary_chats")
    .update({ ...patch, updated_at: now })
    .eq("id", id)
    .eq("updated_at", old.updated_at)
    .select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Stop("This chat was changed in the app at the same moment. Run save again.");
}

/** The day's page has to exist for the chat to show; a title it already has stays unless they asked. */
async function ensureDay({ db, userId }: Ctx, date: string, theme: string | null, asked = false): Promise<string> {
  const read = async () => {
    const { data, error } = await db
      .from("notes")
      .select("id,title")
      .eq("user_id", userId)
      .eq("note_type", "diary")
      .eq("diary_date", date)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data as { id: string; title: string | null } | null;
  };
  let page = await read();
  if (!page) {
    const { error } = await db.from("notes").insert({
      user_id: userId,
      title: formatDiaryDefaultTitle(date, "en"),
      body: "",
      note_type: "diary",
      diary_date: date,
      folder_id: null,
    });
    // 23505: the app made it a moment ago.
    if (error && error.code !== "23505") throw new Error(error.message);
    page = await read();
  }
  if (!page) throw new Error("The day's page could not be made");
  const title = page.title ?? "";
  const unnamed = !title.trim() || isDefaultDiaryTitle(title, date, "en") || isDefaultDiaryTitle(title, date, "vi");
  if (!theme || (!unnamed && !asked)) return title;
  const next = buildDiaryTitledEntry(date, theme, "en");
  must(await db.from("notes").update({ title: next }).eq("id", page.id).select("id").single());
  return next;
}

/** The day's words, page and chats together, sent to the daily task like the app does. */
async function syncDay(ctx: Ctx, date: string): Promise<number> {
  const { db, userId } = ctx;
  // A chat from the evening before can run past midnight.
  const { pages, chats } = await loadDiary(ctx, addCalendarDaysYmd(date, -7));
  const words =
    countDiaryGoalWords(pages.find((p) => p.diary_date === date)?.body ?? "") +
    chatWordsOn(chats.map((c) => ({ ...c, date: c.chat_date })), date);
  const target = await resolveCounterTaskThreshold(db, userId, "diary_write", undefined, date);
  if (!target || words <= 0) return words;
  const { data, error } = await db.rpc("set_daily_task_counter_max", {
    p_user_id: userId,
    p_date: date,
    p_key: "diary_words",
    p_value: words,
  });
  if (error) throw new Error(error.message);
  await syncCounterTaskCompletion(db, userId, date, "diary_write", typeof data === "number" ? data : words, target);
  return words;
}

function saveAbout(dir: string, about: string) {
  const path = join(dir, "about.md");
  const before = readIf(path);
  if (before.trim() === about) return;
  if (before.trim()) writePrivate(join(dir, "about.previous.md"), before);
  writePrivate(path, `${about}\n`);
}

async function save(ctx: Ctx, session: string, rawInput: string, dryRun: boolean) {
  let json: unknown;
  try {
    json = JSON.parse(rawInput);
  } catch {
    throw new Stop("The JSON on stdin could not be read. Nothing was saved.");
  }
  const parsed = saveInput.safeParse(json);
  if (!parsed.success) {
    const what = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Stop(`Nothing was saved. Fix the JSON: ${what}`);
  }
  const input = parsed.data;

  const talks = talksOf(ctx, session);
  const statePath = join(ctx.dir, "saved.json");
  /** Talk → up to when it has been read. */
  const state = JSON.parse(readIf(statePath) || "{}") as Record<string, string>;
  const readAt = new Date().toISOString();
  if (input.drop_last && talks.length) {
    const said = talks.at(-1)!.messages;
    said.splice(said.findLastIndex((m) => m.role === "user") >>> 0);
    if (!said.length) talks.pop();
  }
  const talk = talks.at(-1);
  if (!talk) throw new Stop("No diary chat was found in this session. Nothing was saved.");

  const ids = talks.map((t) => t.id);
  const { data, error } = await ctx.db
    .from("diary_chats")
    .select("id,chat_date,topic,messages,review,updated_at")
    .eq("user_id", ctx.userId)
    .in("id", ids);
  if (error) throw new Error(error.message);
  const stored = new Map(((data ?? []) as ChatRow[]).map((r) => [r.id, r]));

  const dates = new Set<string>();
  const notes: string[] = [];

  // An earlier talk of this session that never got its "/diary done".
  for (const [i, t] of talks.slice(0, -1).entries()) {
    if (stored.has(ids[i]!) || state[ids[i]!] || !ownWords(t.messages)) continue;
    notes.push(`Also saved an earlier chat from ${t.date} that was never closed (${ownWords(t.messages)} words, no mistakes listed).`);
    if (dryRun) continue;
    const firstOwn = t.messages.find((m) => m.role === "user")!.text;
    await storeTalk(ctx, ids[i]!, t.date, null, { topic: clip(firstOwn, 80), messages: t.messages, review: null });
    await ensureDay(ctx, t.date, null);
    state[ids[i]!] = readAt;
    t.messages.forEach((m) => dates.add(appLocalDateYmd(new Date(m.at))));
  }

  const id = ids.at(-1)!;
  const old = stored.get(id) ?? null;
  let messages = talk.messages;
  if (old) {
    const until = state[id] ?? old.messages.at(-1)?.at ?? "";
    const later = talk.messages.filter((m) => m.at > until);
    const firstOwn = later.findIndex((m) => m.role === "user");
    // What comes before it is the list of mistakes, not the talk.
    const more = firstOwn < 0 ? [] : later.slice(firstOwn);
    if (more.length && !input.add_more) {
      throw new Stop(
        `Nothing was saved. This chat is already in the Diary, and they wrote ${more.filter((m) => m.role === "user").length} more message(s), from: ${JSON.stringify(clip(more[0]!.text, 120))}. If that is still diary talk, run save again with "add_more": true. If not, tell them it is already saved.`,
      );
    }
    messages = merge(old.messages, more);
  }
  if (!ownWords(messages)) throw new Stop("They have not written anything in English yet. Nothing was saved.");

  const mine = messages.filter((m) => m.role === "user");
  const fixes = input.fixes.filter(
    (f) => normalizePhrase(f.wrote) !== normalizePhrase(f.better) && mine.some((m) => locatePhrase(m.text, f.wrote)),
  );
  for (const f of input.fixes) {
    if (!fixes.includes(f)) notes.push(`Left out, not their exact words or nothing changed: ${JSON.stringify(f.wrote)}.`);
  }

  if (dryRun) {
    console.log(JSON.stringify({ dryRun: true, id, date: talk.date, known: Boolean(old), words: ownWords(messages), messages, fixes, notes }, null, 1));
    return;
  }
  await storeTalk(ctx, id, talk.date, old, { topic: input.topic, messages, review: { count: messages.length, fixes } });
  state[id] = readAt;
  writePrivate(statePath, JSON.stringify(state));
  const title = await ensureDay(ctx, talk.date, input.title, input.title_asked);
  if (input.about) saveAbout(ctx.dir, input.about);

  messages.forEach((m) => dates.add(appLocalDateYmd(new Date(m.at))));
  const totals: string[] = [];
  for (const date of [...dates].sort()) totals.push(`${date}: ${await syncDay(ctx, date)}/${DIARY_WORD_GOAL} words`);
  console.log(
    [
      "SAVED in the Diary.",
      `Title of the day: ${title}`,
      `This chat: ${ownWords(messages)} of their words, ${messages.length} messages, ${fixes.length} fixes`,
      `Day total, page and chats: ${totals.join("; ")}`,
      ...notes,
    ].join("\n"),
  );
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { user: { type: "string" }, session: { type: "string" }, "dry-run": { type: "boolean", default: false } },
  });
  const [command, ...rest] = positionals;
  if (!values.user) throw new Stop("--user is missing.");
  if (command === "start") return start(await open(values.user));
  if (command === "search") return search(await open(values.user), rest);
  if (command === "hook") return hook(values.user, readFileSync(0, "utf8"));
  if (command === "count" || command === "skip") {
    if (!values.session) throw new Stop("--session is missing.");
    const ctx = await open(values.user);
    if (command === "skip") return skip(ctx, values.session, readFileSync(0, "utf8"));
    return console.log((await count(ctx, values.session)) || "No diary chat in this session.");
  }
  if (command === "save") {
    if (!values.session) throw new Stop("--session is missing.");
    const input = readFileSync(0, "utf8");
    return save(await open(values.user), values.session, input, values["dry-run"]);
  }
  throw new Stop("Use start, search, count, skip or save.");
}

main().catch((e: unknown) => {
  console.log(e instanceof Stop ? e.message : `FAILED: ${e instanceof Error ? e.message : String(e)}`);
  process.exitCode = 1;
});
