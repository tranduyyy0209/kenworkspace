"use client";

import { useEffect, useState } from "react";
import { Loader2, Plus, RefreshCw } from "lucide-react";
import { authFetch } from "@/lib/auth-context";
import type { VocabPair } from "@/app/api/reading/vocab-pairs/route";

async function loadPairs(
  setId: string,
  testId: string,
  part: number,
  refresh = false,
): Promise<VocabPair[]> {
  const params = new URLSearchParams({ setId, testId, part: String(part) });
  if (refresh) params.set("refresh", "1");
  const res = await authFetch(`/api/reading/vocab-pairs?${params}`);
  if (!res.ok) return [];
  const data = (await res.json()) as { pairs?: VocabPair[] };
  return Array.isArray(data.pairs) ? data.pairs : [];
}

function AnswerBadge({ answer }: { answer: string }) {
  if (answer === "TRUE")
    return (
      <span className="rounded px-1.5 py-0.5 text-[10px] font-bold uppercase bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
        ≈ paraphrase
      </span>
    );
  return (
    <span className="rounded px-1.5 py-0.5 text-[10px] font-bold uppercase bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300">
      ✗ contradiction
    </span>
  );
}

function CefrBadge({ cefr }: { cefr: string }) {
  const cls =
    cefr === "C1"
      ? "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300"
      : cefr === "B2"
        ? "bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300"
        : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400";
  return (
    <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${cls}`}>{cefr}</span>
  );
}

export function ReadingVocabPairsPanel({
  setId,
  testId,
  currentPart,
  onAddWord,
  onJumpToQuestion,
}: {
  setId: string;
  testId: string;
  currentPart: number;
  onAddWord: (word: string, example: string) => void;
  onJumpToQuestion?: (qNum: number) => void;
}) {
  const [pairs, setPairs] = useState<VocabPair[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  const load = async (refresh = false) => {
    setLoading(true);
    setError(false);
    try {
      const data = await loadPairs(setId, testId, currentPart, refresh);
      setPairs(data);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!setId || !testId) return;
    setPairs(null);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setId, testId, currentPart]);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-3">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
            Paraphrase pairs · Part {currentPart}
          </p>
          <p className="mt-0.5 text-[11px] text-zinc-400 dark:text-zinc-500">
            Trích từ câu hỏi TRUE/FALSE thật trong đề
          </p>
        </div>
        <button
          type="button"
          onClick={() => load(true)}
          disabled={loading}
          className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          title="Tạo lại"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {loading && pairs === null ? (
        <div className="flex flex-1 items-center justify-center py-10 text-sm text-zinc-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Đang trích xuất…
        </div>
      ) : error ? (
        <p className="py-6 text-center text-sm text-zinc-400">Không thể tải — thử lại.</p>
      ) : pairs !== null && pairs.length === 0 ? (
        <p className="py-6 text-center text-sm text-zinc-400">
          Không tìm thấy cặp paraphrase B2 cho phần này.
        </p>
      ) : pairs === null ? (
        <div className="flex flex-1 items-center justify-center py-10 text-sm text-zinc-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        </div>
      ) : (
        <div className="space-y-2.5">
          {pairs.map((pair) => (
            <div
              key={pair.qNum}
              className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900"
            >
              {/* Header row */}
              <div className="flex items-center gap-2 border-b border-zinc-100 px-3 py-1.5 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => onJumpToQuestion?.(pair.qNum)}
                  className="text-xs font-semibold text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition"
                  title="Nhảy tới câu"
                >
                  Q{pair.qNum}
                </button>
                <AnswerBadge answer={pair.answer} />
                <CefrBadge cefr={pair.cefr} />
                <button
                  type="button"
                  onClick={() =>
                    onAddWord(
                      pair.passage,
                      `[C17T4 Q${pair.qNum}] IELTS paraphrase: "${pair.passage}" ≈ "${pair.question}"`,
                    )
                  }
                  className="ml-auto rounded-md p-1 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                  title="Thêm vào flashcard"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Pair body */}
              <div className="px-3 py-2">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                    {pair.passage}
                  </span>
                  <span className="text-xs text-zinc-400">
                    {pair.answer === "TRUE" ? "≈" : "≠"}
                  </span>
                  <span className="rounded bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-800 dark:bg-sky-900/40 dark:text-sky-300">
                    {pair.question}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">{pair.vi}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
