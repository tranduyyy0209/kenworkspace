"use client";
import { useState } from "react";
import { Plus, Trash2, FileText } from "lucide-react";
import { SoftelTabs } from "@/components/softel/SoftelTabs";

type Policy = {
  id: string;
  title: string;
  content: string;
};

export default function SoftelPoliciesPage() {
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");

  function handleAdd() {
    if (!title.trim() || !content.trim()) return;
    setPolicies((prev) => [
      { id: crypto.randomUUID(), title: title.trim(), content: content.trim() },
      ...prev,
    ]);
    setTitle("");
    setContent("");
  }

  function handleDelete(id: string) {
    setPolicies((prev) => prev.filter((p) => p.id !== id));
  }

  return (
    <div className="mx-auto max-w-4xl">
      <SoftelTabs />
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100 md:text-3xl">
          Kho chính sách
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
          Thêm dần từng chính sách/rule vào đây — nên chia nhỏ theo từng mục để sau này AI trích
          dẫn chính xác. Hiện tại dữ liệu chỉ lưu tạm trên trình duyệt (chưa nối database), bước
          tiếp theo sẽ lưu vĩnh viễn và tạo tìm kiếm ngữ nghĩa.
        </p>
      </div>

      <div className="mb-6 rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <label
          htmlFor="softel-policy-title"
          className="mb-1.5 block text-sm font-semibold text-zinc-800 dark:text-zinc-200"
        >
          Tiêu đề chính sách
        </label>
        <input
          id="softel-policy-title"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="VD: Chính sách hoàn tiền — đơn quá 30 ngày"
          className="mb-3 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-sm text-zinc-900 shadow-sm placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-500/20 dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-100 dark:placeholder:text-zinc-500"
        />
        <label
          htmlFor="softel-policy-content"
          className="mb-1.5 block text-sm font-semibold text-zinc-800 dark:text-zinc-200"
        >
          Nội dung
        </label>
        <textarea
          id="softel-policy-content"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Dán nội dung rule/policy vào đây…"
          className="h-32 w-full resize-none rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-sm leading-relaxed text-zinc-900 shadow-sm placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-500/20 dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-100 dark:placeholder:text-zinc-500"
        />
        <button
          type="button"
          onClick={handleAdd}
          disabled={!title.trim() || !content.trim()}
          className="mt-3 inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          <Plus className="h-4 w-4" aria-hidden />
          Thêm chính sách
        </button>
      </div>

      <div className="space-y-3">
        {policies.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
            Chưa có chính sách nào — thêm chính sách đầu tiên ở form phía trên.
          </p>
        ) : (
          policies.map((policy) => (
            <div
              key={policy.id}
              className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <FileText
                    className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400"
                    aria-hidden
                  />
                  <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {policy.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => handleDelete(policy.id)}
                  aria-label="Xóa chính sách"
                  className="shrink-0 rounded-lg p-1.5 text-zinc-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              </div>
              <p className="mt-2 whitespace-pre-wrap pl-6 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                {policy.content}
              </p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
