"use client";
import { useState } from "react";
import { Loader2, Sparkles, Copy } from "lucide-react";
import { toast } from "react-toastify";
import { SoftelTabs } from "@/components/softel/SoftelTabs";

export default function SoftelTicketsPage() {
  const [ticket, setTicket] = useState("");
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);

  function handleGenerate() {
    if (!ticket.trim() || loading) return;
    setLoading(true);
    setDraft("");
    // Placeholder only — next step wires this to policy retrieval + LLM generation.
    window.setTimeout(() => {
      setDraft(
        "Chưa nối AI ở bước này — đây mới là phần UI.\n\nBước tiếp theo: nối tìm kiếm chính sách liên quan (theo nội dung ticket) rồi để AI soạn bản trả lời kèm trích dẫn chính sách đã dùng.",
      );
      setLoading(false);
    }, 600);
  }

  async function handleCopy() {
    if (!draft) return;
    try {
      await navigator.clipboard.writeText(draft);
      toast.success("Đã copy bản trả lời.");
    } catch {
      toast.error("Không copy được.");
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <SoftelTabs />
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100 md:text-3xl">
          Trả lời ticket khách
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
          Dán nội dung email/ticket của khách vào ô bên dưới. Bản trả lời sẽ được soạn dựa trên
          các chính sách đã lưu ở mục{" "}
          <span className="font-medium text-zinc-800 dark:text-zinc-200">Chính sách</span> —
          luôn kiểm tra lại trước khi gửi cho khách.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <label
            htmlFor="softel-ticket-input"
            className="mb-2 block text-sm font-semibold text-zinc-800 dark:text-zinc-200"
          >
            Nội dung ticket / email khách
          </label>
          <textarea
            id="softel-ticket-input"
            value={ticket}
            onChange={(e) => setTicket(e.target.value)}
            placeholder="Dán nội dung email khách vào đây…"
            className="h-64 w-full resize-none rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-sm leading-relaxed text-zinc-900 shadow-sm placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-500/20 dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-100 dark:placeholder:text-zinc-500"
          />
          <button
            type="button"
            onClick={handleGenerate}
            disabled={!ticket.trim() || loading}
            className="mt-3 inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <Sparkles className="h-4 w-4" aria-hidden />
            )}
            Tạo bản trả lời
          </button>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
              Bản nháp trả lời
            </span>
            {draft ? (
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden />
                Copy
              </button>
            ) : null}
          </div>
          <div className="h-64 w-full overflow-y-auto whitespace-pre-wrap rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-sm leading-relaxed text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-300">
            {draft || (
              <span className="text-zinc-400 dark:text-zinc-500">
                Bản trả lời sẽ hiện ở đây sau khi bạn bấm “Tạo bản trả lời”.
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
