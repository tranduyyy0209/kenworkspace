"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Loader2, Send, Trash2 } from "lucide-react";
import { authFetch } from "@/lib/auth-context";
import { StudyKitChatMarkdown } from "@/components/study-kit-chat-markdown-lazy";

type Msg = { role: "user" | "assistant"; content: string; id: string };

function genId() {
  return Math.random().toString(36).slice(2);
}

export function ReadingPassageChatPanel({
  passageText,
  passageTitle,
}: {
  passageText: string;
  passageTitle?: string;
}) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, loading]);

  const send = async () => {
    const text = input.trim();
    if (!text || loading) return;
    const userMsg: Msg = { role: "user", content: text, id: genId() };
    const next = [...messages, userMsg];
    setMessages(next);
    setInput("");
    setLoading(true);
    try {
      const res = await authFetch("/api/reading/passage-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          passageText,
          messages: next.map((m) => ({ role: m.role, content: m.content })),
          locale: "en",
        }),
      });
      const data = (await res.json()) as { reply?: string; error?: string };
      const reply = data.reply ?? data.error ?? "Không có phản hồi.";
      setMessages((prev) => [...prev, { role: "assistant", content: reply, id: genId() }]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: "Connection error. Please try again.", id: genId() },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void send();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-zinc-100 px-4 py-2 dark:border-zinc-800">
        <div>
          <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            Chat about this passage
          </p>
          {passageTitle ? (
            <p className="mt-0.5 truncate text-[11px] text-zinc-400 dark:text-zinc-500">
              {passageTitle}
            </p>
          ) : null}
        </div>
        {messages.length > 0 ? (
          <button
            type="button"
            onClick={() => setMessages([])}
            className="rounded p-1 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
            title="Clear chat"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-3 space-y-3">
        {messages.length === 0 ? (
          <div className="py-6 text-center text-xs text-zinc-400 dark:text-zinc-500">
            <p>Ask AI about this passage</p>
            <p className="mt-1 text-zinc-300 dark:text-zinc-600">e.g. &ldquo;Why is Q3 FALSE?&rdquo;, &ldquo;What does suppress mean here?&rdquo;</p>
          </div>
        ) : null}
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
          >
            {m.role === "user" ? (
              <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-zinc-900 px-3 py-2 text-xs text-white dark:bg-zinc-100 dark:text-zinc-900">
                {m.content}
              </div>
            ) : (
              <div className="max-w-[92%] rounded-2xl rounded-bl-sm bg-zinc-100 px-3 py-2 text-xs dark:bg-zinc-800">
                <StudyKitChatMarkdown markdown={m.content} />
              </div>
            )}
          </div>
        ))}
        {loading ? (
          <div className="flex justify-start">
            <div className="rounded-2xl rounded-bl-sm bg-zinc-100 px-3 py-2 dark:bg-zinc-800">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-400" />
            </div>
          </div>
        ) : null}
      </div>

      {/* Input */}
      <form
        onSubmit={handleSubmit}
        className="shrink-0 border-t border-zinc-100 p-3 dark:border-zinc-800"
      >
        <div className="flex items-end gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900">
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask about vocab, paraphrase, why TRUE/FALSE…"
            className="min-h-0 flex-1 resize-none bg-transparent text-xs text-zinc-800 placeholder-zinc-400 outline-none dark:text-zinc-100"
            style={{ maxHeight: 96 }}
            onInput={(e) => {
              const t = e.currentTarget;
              t.style.height = "auto";
              t.style.height = `${Math.min(t.scrollHeight, 96)}px`;
            }}
          />
          <button
            type="submit"
            disabled={!input.trim() || loading}
            className="shrink-0 rounded-lg bg-zinc-900 p-1.5 text-white transition hover:bg-zinc-700 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </div>
        <p className="mt-1 text-[10px] text-zinc-400">Enter to send · Shift+Enter for new line</p>
      </form>
    </div>
  );
}
