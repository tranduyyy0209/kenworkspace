import { appLocalDateYmd } from "@/lib/app-timezone";

export type DiaryChatMessage = { role: "user" | "assistant"; text: string; at: string };
export type DiaryChatFix = { wrote: string; better: string; why: string };
/** `count`: how many messages the chat had when it was checked. */
export type DiaryChatReview = { count: number; fixes: DiaryChatFix[] };
export type DiaryChat = {
  id: string;
  date: string;
  topic: string;
  messages: DiaryChatMessage[];
  review: DiaryChatReview | null;
};

export const DIARY_CHAT_TOPIC_MAX = 300;
export const DIARY_CHAT_TEXT_MAX = 1500;
export const DIARY_CHAT_MAX_MESSAGES = 200;
/** Fewer words than this: nothing worth checking yet. */
export const DIARY_CHAT_REVIEW_MIN_WORDS = 20;
/** The longest written page sent to be checked. */
export const DIARY_PAGE_TEXT_MAX = 12_000;

/** English words only: Vietnamese words with accents, numbers alone and emoji do not count. */
export function countChatWords(text: string): number {
  return text
    .normalize("NFC")
    .split(/\s+/)
    .filter((w) => /[a-z]/i.test(w) && !/[^\P{L}a-zA-Z]/u.test(w)).length;
}

export function chatWords(chat: DiaryChat): number {
  return chat.messages.reduce((n, m) => n + (m.role === "user" ? countChatWords(m.text) : 0), 0);
}

/** The user's words sent on this day (Vietnam time), in all chats. */
export function chatWordsOn(chats: DiaryChat[], ymd: string): number {
  let n = 0;
  for (const c of chats)
    for (const m of c.messages)
      if (m.role === "user" && appLocalDateYmd(new Date(m.at)) === ymd) n += countChatWords(m.text);
  return n;
}
