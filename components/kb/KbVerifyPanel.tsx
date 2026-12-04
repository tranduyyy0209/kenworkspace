"use client";

import { useEffect } from "react";
import { Check, RefreshCw, RotateCcw, ShieldCheck, ShieldX, X } from "lucide-react";
import {
  answerQuestion,
  KB_VERIFY_MAX_WRONG,
  startVerify,
  swapQuestion,
  verifyGroups,
  verifyQuestionsLeft,
  type KbVerifyQuestion,
  type KbVerifyState,
} from "@/lib/kb-verify";

/**
 * Verification step of the call checklist: pick the group matching the customer's need, then the first 2
 * questions of that group; wrong → replacement, 3rd wrong → fail.
 */
export function KbVerifyPanel({
  bank,
  state,
  onChange,
  suggestedGroup = null,
}: {
  bank: KbVerifyQuestion[];
  state: KbVerifyState | undefined;
  onChange: (next: KbVerifyState) => void;
  /** Group the AI matched to the customer's request (highlighted). */
  suggestedGroup?: string | null;
}) {
  const groups = verifyGroups(bank);
  const needGroup = groups.length > 0 && (!state?.group || !groups.includes(state.group));

  // Bank without groups: pick the first 2 questions as soon as the step is shown.
  useEffect(() => {
    if (!state && bank.length && !groups.length) onChange(startVerify(bank, null));
  }, [state, bank, groups.length, onChange]);

  if (!bank.length) return null;

  if (needGroup) {
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-zinc-200 p-2.5 dark:border-zinc-700">
        <p className="text-xs text-zinc-500">Nhu cầu của KH thuộc nhóm nào?</p>
        <div className="flex flex-wrap gap-1.5">
          {groups.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => onChange(startVerify(bank, g))}
              className={`rounded-full border px-3 py-1 text-sm font-medium hover:border-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 ${
                g === suggestedGroup
                  ? "border-amber-400 bg-amber-50 text-amber-900 ring-2 ring-amber-200 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-100 dark:ring-amber-900"
                  : "border-zinc-200 text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
              }`}
              title={g === suggestedGroup ? "AI gợi ý nhóm này" : undefined}
            >
              {g}
              {g === suggestedGroup ? " ★" : ""}
            </button>
          ))}
        </div>
      </div>
    );
  }
  if (!state) return null;

  const byId = new Map(bank.map((q) => [q.id, q]));
  const wrong = state.wrong ?? 0;
  const idFailed = state.asked[0]?.answer === false;
  const outOfQuestions = !state.outcome && state.asked.some((a) => a.answer === false);
  const left = verifyQuestionsLeft(bank, state);

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-zinc-200 p-2.5 dark:border-zinc-700">
      <div className="flex items-center gap-2 text-xs text-zinc-500">
        {state.group ? (
          <button
            type="button"
            onClick={() => onChange({ ...state, group: null })}
            className="rounded-full bg-sky-50 px-2 py-0.5 font-medium text-sky-800 hover:bg-sky-100 dark:bg-sky-950/40 dark:text-sky-200"
            title="Đổi nhóm"
          >
            {state.group}
          </button>
        ) : null}
        <span title="Câu 2–3 sai thì thay câu khác, tối đa 2 lần">
          Sai <b className="text-red-600 dark:text-red-400">{wrong}</b>/{KB_VERIFY_MAX_WRONG}
        </span>
        <button
          type="button"
          onClick={() => onChange(startVerify(bank, state.group))}
          className="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          title="Hỏi lại từ đầu nhóm"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Làm lại
        </button>
      </div>

      <ol className="flex flex-col gap-1.5">
        {state.asked.map((a, i) => {
          const q = byId.get(a.qid);
          return (
            <li
              key={`${a.qid}-${i}`}
              className={`flex items-start gap-2 rounded-lg px-2 py-1.5 text-sm ${
                a.answer === true
                  ? "bg-emerald-50 dark:bg-emerald-950/30"
                  : a.answer === false
                    ? "bg-red-50 dark:bg-red-950/30"
                    : "bg-zinc-50 dark:bg-zinc-800/60"
              }`}
            >
              <span className="mt-px shrink-0 text-xs font-semibold text-zinc-400">{i + 1}.</span>
              <span
                className={`min-w-0 flex-1 leading-snug ${
                  a.answer === false ? "text-zinc-400 line-through" : "text-zinc-800 dark:text-zinc-100"
                }`}
              >
                {q?.text ?? "(câu hỏi đã bị xoá khỏi kho)"}
                {i === 0 ? (
                  <span className="ml-1.5 whitespace-nowrap rounded-full bg-red-50 px-1.5 py-px text-[10px] font-medium text-red-700 no-underline dark:bg-red-950/40 dark:text-red-300">
                    sai = thất bại
                  </span>
                ) : null}
              </span>
              {a.answer === null && !state.outcome ? (
                <span className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    aria-label="Khách trả lời đúng"
                    onClick={() => onChange(answerQuestion(bank, state, i, true))}
                    className="rounded-md bg-emerald-600 p-1 text-white hover:bg-emerald-700"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label="Khách trả lời sai"
                    onClick={() => onChange(answerQuestion(bank, state, i, false))}
                    className="rounded-md bg-red-600 p-1 text-white hover:bg-red-700"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden />
                  </button>
                  {i > 0 && left > 0 ? (
                    <button
                      type="button"
                      aria-label="Đổi câu khác"
                      title="Đổi câu khác"
                      onClick={() => onChange(swapQuestion(bank, state, i))}
                      className="rounded-md p-1 text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-700"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  ) : null}
                </span>
              ) : a.answer === true ? (
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
              ) : a.answer === false ? (
                <X className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden />
              ) : null}
            </li>
          );
        })}
      </ol>

      {state.outcome === "success" ? (
        <p className="flex items-center gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-300">
          <ShieldCheck className="h-4 w-4" aria-hidden /> Xác thực thành công
        </p>
      ) : state.outcome === "fail" ? (
        <p className="flex items-center gap-1.5 text-sm font-medium text-red-600 dark:text-red-400">
          <ShieldX className="h-4 w-4" aria-hidden /> Xác thực thất bại {idFailed ? "(sai câu định danh)" : `(sai ${wrong} câu)`}
        </p>
      ) : outOfQuestions ? (
        <p className="text-xs text-amber-700 dark:text-amber-300">Hết câu hỏi trong kho — thêm câu ở “Sửa”.</p>
      ) : null}
    </div>
  );
}
