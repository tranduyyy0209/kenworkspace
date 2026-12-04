"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Check, Copy, Loader2, Sparkles } from "lucide-react";
import { getKbChatMessages } from "@/components/kb/KbAskPanel";
import { authFetch } from "@/lib/auth-context";

export type KbWorkcodeValue = { workcode: string; topic: string };

function CopyBtn({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      disabled={!text}
      aria-label="Sao chép"
      title="Sao chép"
      className="shrink-0 rounded p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 disabled:opacity-30 dark:hover:bg-zinc-800"
      onClick={() =>
        void navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          window.setTimeout(() => setDone(false), 1200);
        })
      }
    >
      {done ? <Check className="h-4 w-4 text-emerald-600" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
    </button>
  );
}

/** End of call: AI picks a workcode from the user's list + a one-line topic, from the KB chat of this call. */
export function KbWorkcodeBox({
  value,
  onChange,
  workcodes,
  note,
}: {
  value: KbWorkcodeValue;
  onChange: (v: KbWorkcodeValue) => void;
  workcodes: string[];
  note: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const topicRef = useRef<HTMLTextAreaElement>(null);
  // Topic box grows with its text (never hides a line).
  useLayoutEffect(() => {
    const el = topicRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight + 2, 160)}px`;
  }, [value.topic]);

  const suggest = async () => {
    const messages = getKbChatMessages()
      .filter((m): m is Exclude<typeof m, { role: "error" }> => m.role !== "error" && Boolean(m.content.trim()))
      .map((m) => ({ role: m.role, content: m.content.slice(0, 8000) }))
      .slice(-40);
    if (!messages.some((m) => m.role === "user")) {
      setError("Chưa có câu hỏi nào trong khung chat để gợi ý.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await authFetch("/api/kb/workcode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages, note: note.slice(0, 1000) }),
      });
      const j = (await res.json().catch(() => ({}))) as { workcode?: string; topic?: string; hasList?: boolean; error?: string };
      if (!res.ok) {
        setError(j.error || "Không gợi ý được, thử lại.");
        return;
      }
      onChange({ workcode: j.workcode ?? "", topic: j.topic ?? "" });
      if (!j.hasList) setError("Chưa có danh sách workcode — thêm trong Sửa kịch bản.");
      else if (!j.workcode) setError("Không có workcode nào khớp trong danh sách, chọn tay giúp mình.");
    } catch {
      setError("Mất kết nối, thử lại.");
    } finally {
      setBusy(false);
    }
  };

  const options = value.workcode && !workcodes.includes(value.workcode) ? [value.workcode, ...workcodes] : workcodes;

  return (
    <section className="mt-3 flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-700 dark:bg-zinc-900">
      <div className="flex items-center gap-2">
        <h3 className="flex-1 text-sm font-semibold text-zinc-900 dark:text-zinc-100">Workcode & chủ đề</h3>
        <button
          type="button"
          disabled={busy}
          onClick={() => void suggest()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Sparkles className="h-3.5 w-3.5" aria-hidden />}
          Gợi ý
        </button>
      </div>
      <div className="flex items-center gap-1">
        <select
          value={value.workcode}
          onChange={(e) => onChange({ ...value, workcode: e.target.value })}
          aria-label="Workcode"
          className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900"
        >
          <option value="">— Workcode —</option>
          {options.map((w) => (
            <option key={w} value={w}>
              {w}
            </option>
          ))}
        </select>
        <CopyBtn text={value.workcode} />
      </div>
      <div className="flex items-start gap-1">
        <textarea
          ref={topicRef}
          rows={1}
          value={value.topic}
          onChange={(e) => onChange({ ...value, topic: e.target.value.replace(/\n/g, " ").slice(0, 300) })}
          placeholder="Chủ đề / nội dung cuộc gọi (1 dòng)"
          aria-label="Chủ đề cuộc gọi"
          className="min-w-0 flex-1 resize-none overflow-y-auto rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs leading-relaxed outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900"
        />
        <CopyBtn text={value.topic} />
      </div>
      {error ? <p className="text-xs text-amber-700 dark:text-amber-300">{error}</p> : null}
    </section>
  );
}
