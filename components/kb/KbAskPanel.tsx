"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Loader2, MessageSquarePlus, SendHorizontal, Sparkles } from "lucide-react";
import { authFetch } from "@/lib/auth-context";
import type { KbAskResponse, KbAskSource, KbInternalNote } from "@/lib/kb-documents";

export type KbChatMessage =
  | { role: "user"; content: string }
  | {
      role: "assistant";
      content: string;
      sources: KbAskSource[];
      notFound?: boolean;
      uncited?: boolean;
      /** Verbatim "🔒" internal notes of the cited topics. */
      notes?: KbInternalNote[];
      /** Answer is still arriving. */
      streaming?: boolean;
    }
  | { role: "error"; content: string };

function formatDate(ymd: string | null): string {
  if (!ymd) return "";
  const [y, m, d] = ymd.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

/** Turn "[1][3]" markers into clickable chips. */
function renderWithCitations(text: string, sources: KbAskSource[], onOpen: (s: KbAskSource) => void): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\[(\d{1,2})\]/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const n = Number(m[1]);
    const src = sources.find((s) => s.n === n);
    out.push(
      src ? (
        <button
          key={`c${k++}`}
          type="button"
          onClick={() => onOpen(src)}
          title={`${src.docTitle}${src.heading ? ` › ${src.heading}` : ""}`}
          className="mx-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded bg-sky-100 px-1 align-text-top text-[11px] font-semibold text-sky-800 hover:bg-sky-200 dark:bg-sky-900/60 dark:text-sky-200"
        >
          {n}
        </button>
      ) : (
        m[0]
      ),
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function AnswerBody({
  msg,
  onOpenSource,
}: {
  msg: Extract<KbChatMessage, { role: "assistant" }>;
  onOpenSource: (s: KbAskSource) => void;
}) {
  const [showOthers, setShowOthers] = useState(false);
  // A "▶ label:" step the model left inside a line starts its own bullet (read step by step).
  const lines = msg.content
    .replace(/\s*▶\s*/g, "\n- ")
    .split("\n")
    .filter((l) => l.trim() && l.trim() !== "-");
  const cited = msg.sources.filter((s) => s.cited);
  const others = msg.sources.filter((s) => !s.cited);

  const sourceRow = (s: KbAskSource) => (
    <li key={s.n}>
      <button
        type="button"
        onClick={() => onOpenSource(s)}
        className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-left text-xs hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
      >
        <span className="font-semibold text-sky-700 dark:text-sky-300">[{s.n}]</span>{" "}
        <span className="font-medium text-zinc-800 dark:text-zinc-200">{s.docTitle}</span>
        {s.heading ? <span className="text-zinc-500"> › {s.heading}</span> : null}
        {s.policyDate ? <span className="text-zinc-400"> · policy {formatDate(s.policyDate)}</span> : null}
        <span className="mt-1 line-clamp-2 block text-zinc-500 dark:text-zinc-400">{s.content}</span>
      </button>
    </li>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5 text-sm leading-relaxed text-zinc-800 dark:text-zinc-100">
        {lines.map((l, i) => {
          // "- a" / "• a" = bullet; "  - a" / "+ a" = sub-bullet (older answers used "+").
          const m = /^(\s*)([-•+])\s+/.exec(l);
          const sub = Boolean(m && (m[1].length >= 2 || m[2] === "+"));
          const body = renderWithCitations(m ? l.slice(m[0].length) : l.trim(), msg.sources, onOpenSource);
          return m ? (
            <div key={i} className={`flex gap-2 ${sub ? "pl-6" : "pl-1"}`}>
              <span className="text-zinc-400">{sub ? "–" : "•"}</span>
              <span>{body}</span>
            </div>
          ) : (
            <p key={i}>{body}</p>
          );
        })}
      </div>
      {msg.streaming ? null : msg.uncited ? (
        <p className="flex items-start gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800 dark:bg-red-950/40 dark:text-red-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          Câu trả lời này không có trích nguồn: đừng dùng, hãy mở các đoạn bên dưới để tự kiểm tra.
        </p>
      ) : null}
      {!msg.streaming && msg.notes?.length ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
          <p className="mb-1 font-semibold">🔒 Ghi chú nội bộ (nguyên văn tài liệu)</p>
          <div className="flex flex-col gap-2">
            {msg.notes.map((n) => (
              <div key={`${n.docTitle}|${n.topic}`}>
                {msg.notes!.length > 1 ? <p className="font-medium text-amber-800 dark:text-amber-300">{n.topic}</p> : null}
                <ul className="flex flex-col gap-0.5">
                  {n.lines.map((l, i) => {
                    const bullet = l.startsWith("- ");
                    return (
                      <li key={i} className={`flex gap-1.5 ${bullet ? "pl-3" : ""}`}>
                        <span className="text-amber-500">{bullet ? "–" : "•"}</span>
                        <span>{bullet ? l.slice(2) : l}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {!msg.streaming && cited.length ? (
        <div>
          <p className="mb-1 text-xs font-medium text-zinc-500">Nguồn</p>
          <ul className="flex flex-col gap-1.5">{cited.map(sourceRow)}</ul>
        </div>
      ) : null}
      {!msg.streaming && others.length ? (
        <div>
          <button
            type="button"
            className="text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
            onClick={() => setShowOthers((v) => !v)}
          >
            {showOthers ? "Ẩn" : "Xem"} {others.length} đoạn liên quan khác
          </button>
          {showOthers ? <ul className="mt-1.5 flex flex-col gap-1.5">{others.map(sourceRow)}</ul> : null}
        </div>
      ) : null}
    </div>
  );
}

type StreamEvent =
  | { type: "meta"; sources: KbAskSource[] }
  | { type: "delta"; text: string }
  | { type: "done"; answer: string; cited: number[]; notFound?: boolean; uncited?: boolean; notes?: KbInternalNote[] }
  | { type: "verify"; need: "yes" | "no" | "card" | "skip"; group: string | null; case: string | null; reason: string }
  | { type: "error"; error: string };

/** Window event the call checklist listens to (does the customer's request need verification?). */
export const KB_VERIFY_HINT_EVENT = "kb-verify-hint";
export type KbVerifyHint = {
  need: "yes" | "no" | "card" | "skip";
  group: string | null;
  /** "##" situation of the call script matching the question (highlighted in the checklist). */
  case: string | null;
  reason: string;
  question: string;
};

/** Consume the NDJSON answer stream from /api/kb/ask, growing one assistant message as text arrives. */
async function readAnswerStream(
  body: ReadableStream<Uint8Array>,
  setMessages: (fn: (prev: KbChatMessage[]) => KbChatMessage[]) => void,
  question: string,
) {
  const updateLast = (fn: (m: Extract<KbChatMessage, { role: "assistant" }>) => KbChatMessage) =>
    setMessages((prev) => {
      const i = prev.length - 1;
      const m = prev[i];
      if (!m || m.role !== "assistant" || !m.streaming) return prev;
      return [...prev.slice(0, i), fn(m)];
    });
  setMessages((prev) => [...prev, { role: "assistant", content: "", sources: [], streaming: true }]);

  const reader = body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let finished = false;
  const handle = (ev: StreamEvent) => {
    if (ev.type === "meta") updateLast((m) => ({ ...m, sources: ev.sources }));
    else if (ev.type === "verify") {
      const detail: KbVerifyHint = { need: ev.need, group: ev.group, case: ev.case, reason: ev.reason, question };
      window.dispatchEvent(new CustomEvent(KB_VERIFY_HINT_EVENT, { detail }));
    }
    else if (ev.type === "delta") updateLast((m) => ({ ...m, content: m.content + ev.text }));
    else if (ev.type === "done") {
      finished = true;
      const cited = new Set(ev.cited);
      updateLast((m) => ({
        ...m,
        content: ev.answer,
        sources: m.sources.map((s) => ({ ...s, cited: cited.has(s.n) })),
        notFound: ev.notFound,
        uncited: ev.uncited,
        notes: ev.notes,
        streaming: false,
      }));
    } else if (ev.type === "error") {
      finished = true;
      updateLast(() => ({ role: "error", content: ev.error }));
    }
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buf += dec.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (line) handle(JSON.parse(line) as StreamEvent);
    }
    if (done) break;
  }
  if (!finished) updateLast(() => ({ role: "error", content: "Mất kết nối giữa chừng, thử lại." }));
}

/** Latest chat of the page, read by the call checklist to suggest a workcode after the call. */
let latestChat: KbChatMessage[] = [];
export function getKbChatMessages(): KbChatMessage[] {
  return latestChat;
}

export function KbAskPanel({
  messages,
  setMessages,
  onOpenSource,
}: {
  messages: KbChatMessage[];
  setMessages: (fn: (prev: KbChatMessage[]) => KbChatMessage[]) => void;
  onOpenSource: (s: KbAskSource) => void;
}) {
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // Grow the box with its text (up to max-h-40, then it scrolls) so long questions are never cut off.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight + 2, 160)}px`;
  }, [input]);

  useEffect(() => {
    latestChat = messages;
  }, [messages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, busy]);

  const send = async () => {
    const q = input.trim();
    if (!q || busy) return;
    const convo = [
      ...messages.filter((m): m is Exclude<KbChatMessage, { role: "error" }> => m.role !== "error"),
      { role: "user" as const, content: q },
    ];
    setMessages((prev) => [...prev, { role: "user", content: q }]);
    setInput("");
    setBusy(true);
    try {
      const res = await authFetch("/api/kb/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: convo.map((m) => ({ role: m.role, content: m.content })) }),
      });
      const ct = res.headers.get("content-type") ?? "";
      if (res.ok && res.body && ct.includes("ndjson")) {
        await readAnswerStream(res.body, setMessages, q);
      } else {
        const j = (await res.json().catch(() => ({}))) as Partial<KbAskResponse> & { error?: string };
        if (!res.ok || typeof j.answer !== "string") {
          setMessages((prev) => [...prev, { role: "error", content: j.error || "Không hỏi được, thử lại." }]);
        } else {
          setMessages((prev) => [
            ...prev,
            {
              role: "assistant",
              content: j.answer!,
              sources: j.sources ?? [],
              notFound: j.notFound,
              uncited: j.uncited,
            },
          ]);
        }
      }
    } catch {
      setMessages((prev) => [
        ...prev.filter((m) => !(m.role === "assistant" && m.streaming)),
        { role: "error", content: "Mất kết nối, thử lại." },
      ]);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  return (
    <div className="flex min-h-[60vh] flex-1 flex-col rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-3 dark:border-zinc-800">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-sky-600" aria-hidden />
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Hỏi tài liệu</h2>
        </div>
        {messages.length ? (
          <button
            type="button"
            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
            onClick={() => setMessages(() => [])}
            disabled={busy}
          >
            <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden /> Cuộc hỏi mới
          </button>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
        {!messages.length ? (
          <div className="m-auto max-w-md text-center text-sm text-zinc-500 dark:text-zinc-400">
            <p className="font-medium text-zinc-700 dark:text-zinc-200">Hỏi bất cứ điều gì có trong tài liệu.</p>
            <p className="mt-1">
              Gõ không dấu cũng được. AI chỉ trả lời từ tài liệu bạn đã tải lên,
              mỗi ý kèm nguồn. Bấm số nguồn để mở đúng đoạn trong tài liệu.
            </p>
          </div>
        ) : (
          messages.map((m, i) =>
            m.role === "user" ? (
              <div key={i} className="max-w-[85%] self-end rounded-2xl bg-zinc-900 px-3.5 py-2 text-sm text-white dark:bg-zinc-100 dark:text-zinc-900">
                {m.content}
              </div>
            ) : m.role === "error" ? (
              <p key={i} className="text-sm text-red-600 dark:text-red-400">{m.content}</p>
            ) : (
              <div key={i} className="max-w-[95%] self-start">
                <AnswerBody msg={m} onOpenSource={onOpenSource} />
              </div>
            ),
          )
        )}
        {busy && !(messages[messages.length - 1]?.role === "assistant") ? (
          <div className="flex items-center gap-2 text-sm text-zinc-500">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Đang tra tài liệu…
          </div>
        ) : null}
        <div ref={bottomRef} />
      </div>

      <form
        className="flex items-end gap-2 border-t border-zinc-100 p-3 dark:border-zinc-800"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <textarea
          ref={inputRef}
          rows={1}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send();
            }
          }}
          placeholder={messages.length ? "Hỏi tiếp…" : "Hỏi gì về tài liệu?"}
          className="max-h-40 min-h-[40px] flex-1 resize-none overflow-y-auto rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm leading-relaxed outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          aria-label="Gửi"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-zinc-900 text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900"
        >
          <SendHorizontal className="h-4 w-4" aria-hidden />
        </button>
      </form>
    </div>
  );
}
