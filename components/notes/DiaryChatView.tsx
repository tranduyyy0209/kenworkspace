"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { toast } from "react-toastify";
import { ArrowUp, Loader2, RotateCcw, Shuffle, Sparkles, SpellCheck, Trash2 } from "lucide-react";
import { authFetch } from "@/lib/auth-context";
import {
  DIARY_CHAT_REVIEW_MIN_WORDS,
  DIARY_CHAT_TEXT_MAX,
  DIARY_CHAT_TOPIC_MAX,
  chatWords,
  type DiaryChat,
  type DiaryChatMessage,
} from "@/lib/diary-chat/shared";
import { DIARY_CHAT_TOPICS, pickChatPrompt } from "@/lib/diary-chat/topics";
import { DIARY_WORD_GOAL } from "@/lib/diary-stats";
import { DIARY_TOOLBAR_BTN, DIARY_TOOLBAR_ICON_BTN } from "@/lib/diary-toolbar";
import type { TranslationKey } from "@/lib/i18n";

type T = (key: TranslationKey) => string;

type RoomProps = {
  /** The chats of the day shown, oldest first. */
  dayChats: DiaryChat[];
  onOpen: (id: string | null) => void;
  onChange: (update: (prev: DiaryChat[]) => DiaryChat[]) => void;
  /** Today's words, diary entry and chats together. */
  totalWords: number;
  t: T;
};

type Reply = { chat?: DiaryChat; error?: string };

async function post(path: string, body: object): Promise<Reply> {
  try {
    const res = await authFetch(`/api/diary/chat${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json()) as Reply;
    return res.ok ? data : { error: data.error ?? "ai" };
  } catch {
    return { error: "network" };
  }
}

function showError(code: string, t: T) {
  toast.error(
    t(code === "budget" ? "diaryChatErrorBudget" : code === "conflict" ? "diaryChatErrorConflict" : "diaryChatError"),
  );
}

/** A new chat about a topic, or opened by their own first message (`text`); null (and a toast) when it failed. */
export async function startDiaryChat(body: { topic: string } | { text: string }, t: T): Promise<DiaryChat | null> {
  const { chat, error } = await post("", body);
  if (chat) return chat;
  showError(error ?? "ai", t);
  return null;
}

/** What to talk about: a prompt in any language, then the AI opens the chat. */
export function DiaryChatTopicBar({ onStarted, t }: { onStarted: (chat: DiaryChat) => void; t: T }) {
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const boxRef = useRef<HTMLInputElement | null>(null);

  async function start() {
    const text = topic.trim();
    if (text.length < 2 || busy) return;
    setBusy(true);
    const chat = await startDiaryChat({ topic: text }, t);
    setBusy(false);
    if (!chat) return;
    setTopic("");
    onStarted(chat);
  }

  function suggest(i: number | null) {
    setTopic((cur) => pickChatPrompt(i, cur));
    boxRef.current?.focus();
  }

  const chip = `${DIARY_TOOLBAR_BTN} border border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:text-zinc-900 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-50`;

  return (
    <div className="flex w-full min-w-0 flex-col gap-2">
      <div className="flex w-full min-w-0 items-center gap-1.5">
        <Sparkles className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
        <input
          ref={boxRef}
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) void start();
          }}
          maxLength={DIARY_CHAT_TOPIC_MAX}
          disabled={busy}
          placeholder={t("diaryChatHeading")}
          aria-label={t("diaryChatHeading")}
          className="h-9 min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-2 text-base text-zinc-800 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none disabled:opacity-60 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 md:h-7 md:text-xs"
        />
        <button
          type="button"
          onClick={() => void start()}
          disabled={busy || topic.trim().length < 2}
          className={`${DIARY_TOOLBAR_BTN} bg-zinc-900 text-white hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900`}
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
          {t("diaryChatStart")}
        </button>
      </div>
      <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
        <button type="button" disabled={busy} onClick={() => suggest(null)} className={chip}>
          <Shuffle className="h-3 w-3" aria-hidden />
          {t("diaryChatSurprise")}
        </button>
        {DIARY_CHAT_TOPICS.map((x, i) => (
          <button key={x.labelKey} type="button" disabled={busy} onClick={() => suggest(i)} className={chip}>
            {t(x.labelKey)}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Same box and font as the editor it stands in for. */
const FRAME =
  "@container flex min-h-0 flex-col overflow-hidden [font-family:var(--font-nunito)] rounded-xl border border-zinc-300 bg-white dark:border-zinc-700 dark:bg-zinc-950";

/** Nothing said yet: no taller than the empty editor. */
const EMPTY_FRAME = `${FRAME} h-[60dvh] md:h-[300px]`;

/** The chat in the place of the editor. */
export function DiaryChatRoom({
  chat,
  loading,
  onStarted,
  ...rest
}: RoomProps & { chat: DiaryChat | null; loading: boolean; onStarted: (chat: DiaryChat) => void }) {
  if (chat) return <ChatRoom key={chat.id} chat={chat} {...rest} />;
  if (loading) {
    return (
      <div className={`${EMPTY_FRAME} items-center justify-center text-zinc-400`}>
        <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
      </div>
    );
  }
  return <EmptyRoom onStarted={onStarted} t={rest.t} />;
}

const bubbleClass = (role: DiaryChatMessage["role"]) =>
  `max-w-[min(85%,40rem)] whitespace-pre-wrap break-words rounded-xl px-3 py-1.5 text-sm leading-relaxed ${
    role === "user"
      ? "self-end bg-amber-100 text-zinc-900 dark:bg-amber-900/40 dark:text-amber-50"
      : "self-start bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100"
  }`;

function TypingDots() {
  return (
    <div className="flex gap-1 self-start rounded-xl bg-zinc-100 px-3.5 py-3 dark:bg-zinc-800">
      {[0, 150, 300].map((d) => (
        <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-zinc-400" style={{ animationDelay: `${d}ms` }} />
      ))}
    </div>
  );
}

/** No chat yet: the first message starts one. */
function EmptyRoom({ onStarted, t }: { onStarted: (chat: DiaryChat) => void; t: T }) {
  const [text, setText] = useState("");
  const [pending, setPending] = useState("");

  async function start() {
    const message = text.trim();
    if (!message || pending) return;
    setText("");
    setPending(message);
    const chat = await startDiaryChat({ text: message }, t);
    if (chat) return onStarted(chat);
    setPending("");
    setText((cur) => cur || message);
  }

  return (
    <div className={EMPTY_FRAME}>
      {pending ? (
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3 sm:p-4">
          <div className={`${bubbleClass("user")} opacity-70`}>{pending}</div>
          <TypingDots />
        </div>
      ) : (
        <Composer text={text} setText={setText} busy={false} onSend={() => void start()} autoFocus tall t={t} />
      )}
    </div>
  );
}

function Composer({
  text,
  setText,
  busy,
  onSend,
  autoFocus,
  boxRef,
  tall = false,
  t,
}: {
  text: string;
  setText: (text: string) => void;
  busy: boolean;
  onSend: () => void;
  autoFocus: boolean;
  boxRef?: RefObject<HTMLTextAreaElement | null>;
  /** Fills the box, like the empty editor. */
  tall?: boolean;
  t: T;
}) {
  const ownRef = useRef<HTMLTextAreaElement | null>(null);
  const ref = boxRef ?? ownRef;

  // The box grows with the text, up to a few lines.
  useEffect(() => {
    const el = ref.current;
    if (!el || tall) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text, ref, tall]);

  return (
    // In a chat, narrow: room on the right for the music icon.
    <div
      className={`flex items-end gap-2 p-2 pl-0 ${
        tall
          ? "min-h-0 flex-1"
          : "shrink-0 border-t border-zinc-200 pr-[4.5rem] @min-[54rem]:pr-4 dark:border-zinc-800"
      }`}
    >
        <textarea
          ref={ref}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            if (text.trim() && !busy) onSend();
          }}
          rows={1}
          maxLength={DIARY_CHAT_TEXT_MAX}
          autoFocus={autoFocus}
          lang="en"
          spellCheck
          placeholder={t("diaryChatMessage")}
          aria-label={t("diaryChatMessage")}
          className={`min-h-7 min-w-0 flex-1 resize-none bg-transparent px-4 text-base leading-normal text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-100 md:text-sm ${
            tall ? "h-full py-1.5" : "py-1"
          }`}
        />
        <button
          type="button"
          onClick={onSend}
          disabled={busy || !text.trim()}
          title={t("diaryChatSend")}
          aria-label={t("diaryChatSend")}
          className={`${DIARY_TOOLBAR_ICON_BTN} bg-zinc-900 text-white hover:bg-zinc-800 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200`}
        >
          <ArrowUp className="h-3.5 w-3.5" strokeWidth={2.5} />
        </button>
    </div>
  );
}

// ─── One chat ────────────────────────────────────────────────────────────────

function ChatRoom({ chat, dayChats, onOpen, onChange, totalWords, t }: RoomProps & { chat: DiaryChat }) {
  const [text, setText] = useState("");
  /** Sent, not confirmed by the server yet. */
  const [pending, setPending] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const boxRef = useRef<HTMLTextAreaElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const words = chatWords(chat);
  const review = chat.review;
  const reviewed = review?.count === chat.messages.length;
  const noReply = !waiting && chat.messages.at(-1)?.role === "user";
  const busy = waiting || checking || deleting;

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [chat.messages.length, pending, waiting, review]);

  const put = (next: DiaryChat) => onChange((prev) => prev.map((c) => (c.id === next.id ? next : c)));

  /** No `message`: only ask for the reply that is missing. */
  async function send(message?: string) {
    if (busy) return;
    if (message) {
      setText("");
      setPending(message);
    }
    setWaiting(true);
    const { chat: next, error } = await post(`/${chat.id}`, message ? { text: message } : {});
    setWaiting(false);
    setPending(null);
    if (next) put(next);
    else if (message) setText((cur) => cur || message);
    if (error) showError(error, t);
    boxRef.current?.focus();
  }

  async function check() {
    if (busy) return;
    setChecking(true);
    const { chat: next, error } = await post(`/${chat.id}/review`, {});
    setChecking(false);
    if (next) put(next);
    else showError(error ?? "ai", t);
  }

  async function remove() {
    setDeleting(true);
    const res = await authFetch(`/api/diary/chat/${chat.id}`, { method: "DELETE" }).catch(() => null);
    setDeleting(false);
    if (!res?.ok) return showError("network", t);
    onOpen(null);
    onChange((prev) => prev.filter((c) => c.id !== chat.id));
  }

  const iconBtn = `${DIARY_TOOLBAR_ICON_BTN} text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100`;
  const message = text.trim();

  const bubble = (m: Pick<DiaryChatMessage, "role" | "text">, key: string, faded = false) => (
    <div
      key={key}
      className={`${bubbleClass(m.role)} ${faded ? "opacity-70" : ""}`}
    >
      {m.text}
    </div>
  );

  const reviewCard = review ? (
    <div
      key="review"
      className="my-2 flex w-full flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30"
    >
      {review.fixes.length === 0 ? (
        <p className="text-sm text-emerald-900 dark:text-emerald-100">{t("diaryChatNoFixes")}</p>
      ) : (
        review.fixes.map((f, i) => (
          <div key={i} className="text-sm leading-relaxed">
            <p>
              <span className="text-red-700 line-through decoration-red-400 dark:text-red-300">{f.wrote}</span>
              <span className="mx-1.5 text-zinc-400">→</span>
              <span className="font-semibold text-emerald-800 dark:text-emerald-200">{f.better}</span>
            </p>
            {f.why ? <p className="mt-0.5 text-zinc-600 dark:text-zinc-400">{f.why}</p> : null}
          </div>
        ))
      )}
    </div>
  ) : null;

  return (
    <div className={`${FRAME} flex-1`}>
      <div className="flex shrink-0 items-center gap-1 border-b border-zinc-200 bg-zinc-50 px-1.5 py-1 dark:border-zinc-800 dark:bg-zinc-900">
        {dayChats.length > 1 ? (
          <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none]">
            {dayChats.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={c.id === chat.id}
                onClick={() => onOpen(c.id)}
                title={c.topic}
                className={`h-7 max-w-[14rem] shrink-0 truncate rounded-md px-2 text-xs ${
                  c.id === chat.id
                    ? "bg-zinc-200/80 font-semibold text-zinc-900 dark:bg-zinc-700 dark:text-zinc-50"
                    : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                }`}
              >
                {c.topic}
              </button>
            ))}
          </div>
        ) : (
          <h2 className="min-w-0 flex-1 truncate px-2 text-xs font-semibold text-zinc-900 dark:text-zinc-50" title={chat.topic}>
            {chat.topic}
          </h2>
        )}
        <button
          type="button"
          onClick={() => void check()}
          disabled={busy || reviewed || words < DIARY_CHAT_REVIEW_MIN_WORDS}
          title={t("diaryChatCheck")}
          aria-label={t("diaryChatCheck")}
          className={`${DIARY_TOOLBAR_BTN} disabled:opacity-40 ${
            totalWords >= DIARY_WORD_GOAL && !reviewed
              ? "bg-emerald-600 text-white hover:bg-emerald-700"
              : "border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200"
          }`}
        >
          {checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <SpellCheck className="h-3.5 w-3.5" aria-hidden />}
          <span className="hidden sm:inline">{t("diaryChatCheck")}</span>
        </button>
        {confirmDelete ? (
          <>
            <button
              type="button"
              disabled={deleting}
              onClick={() => void remove()}
              className={`${DIARY_TOOLBAR_BTN} bg-red-600 text-white hover:bg-red-700 disabled:opacity-50`}
            >
              {t("deleteButton")}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className={`${DIARY_TOOLBAR_BTN} text-zinc-600 hover:bg-zinc-200 dark:text-zinc-300 dark:hover:bg-zinc-800`}
            >
              {t("cancel")}
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmDelete(true)}
            className={iconBtn}
            title={t("diaryChatDelete")}
            aria-label={t("diaryChatDelete")}
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        )}
      </div>

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4" aria-live="polite">
        <div className="flex w-full flex-col gap-2">
          {chat.messages.flatMap((m, i) => [
            bubble(m, String(i)),
            // The fixes stay where the chat was checked.
            ...(review && review.count === i + 1 ? [reviewCard] : []),
          ])}
          {pending ? bubble({ role: "user", text: pending }, "pending", true) : null}
          {waiting ? <TypingDots /> : null}
          {noReply ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void send()}
              className="inline-flex items-center gap-1.5 self-start rounded-full border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <RotateCcw className="h-3 w-3" aria-hidden />
              {t("diaryChatRetry")}
            </button>
          ) : null}
        </div>
      </div>

      <Composer
        text={text}
        setText={setText}
        busy={busy}
        onSend={() => void send(message)}
        autoFocus={chat.messages.length <= 2}
        boxRef={boxRef}
        t={t}
      />
    </div>
  );
}
