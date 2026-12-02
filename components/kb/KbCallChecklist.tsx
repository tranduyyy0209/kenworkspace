"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Circle, PhoneCall, PhoneOff } from "lucide-react";
import { KbScriptLine } from "@/components/kb/KbScriptLine";
import { fillAgentName, isKbCheckLine, kbCheckText, type KbCallScript, type KbScriptStep } from "@/lib/kb-call-script";

/**
 * Per-call checklist: every call gets its own record (kept in this browser, newest first).
 * Items come from "[ ]" lines of the call script; a step without items has one implicit item.
 */

type CallRecord = {
  id: string;
  startedAt: string;
  note: string;
  /** Ticked item keys ("stepId::item text"). */
  checked: string[];
  finishedAt: string | null;
};

const STORAGE_KEY = "kb-call-checklists-v1";
const MAX_CALLS = 30;

function loadCalls(): CallRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const list = raw ? (JSON.parse(raw) as CallRecord[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function newCall(): CallRecord {
  return { id: `c${Date.now().toString(36)}`, startedAt: new Date().toISOString(), note: "", checked: [], finishedAt: null };
}

function timeLabel(iso: string): string {
  try {
    return new Date(iso).toLocaleString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
    });
  } catch {
    return iso;
  }
}

type Item = { key: string; text: string };

function stepItems(step: KbScriptStep, agentName: string): Item[] {
  const items = step.lines
    .filter(isKbCheckLine)
    .map((l) => kbCheckText(fillAgentName(l, agentName)))
    .filter(Boolean)
    .map((text) => ({ key: `${step.id}::${text}`, text }));
  return items.length ? items : [{ key: `${step.id}::__done`, text: `Đã xong bước "${step.title}"` }];
}

export function KbCallChecklist({ script }: { script: KbCallScript }) {
  const [calls, setCalls] = useState<CallRecord[]>(() => {
    const list = loadCalls();
    return list.length ? list : [newCall()];
  });
  const [currentId, setCurrentId] = useState<string>(() => calls[0].id);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showLines, setShowLines] = useState<Record<string, boolean>>({});
  const [confirmFinish, setConfirmFinish] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(calls.slice(0, MAX_CALLS)));
    } catch {
      /* storage full / disabled */
    }
  }, [calls]);

  const call = calls.find((c) => c.id === currentId) ?? calls[0];
  const checked = useMemo(() => new Set(call.checked), [call.checked]);

  const steps = useMemo(
    () => script.steps.map((s) => ({ step: s, items: stepItems(s, script.agentName) })),
    [script],
  );
  const stepDone = (items: Item[]) => items.every((it) => checked.has(it.key));
  const required = steps.filter((s) => s.step.required);
  const reqItems = required.flatMap((s) => s.items);
  const reqDone = reqItems.filter((it) => checked.has(it.key)).length;
  const missing = required
    .map((s) => ({ title: s.step.title, items: s.items.filter((it) => !checked.has(it.key)) }))
    .filter((m) => m.items.length);

  // Open the first unfinished required step (then optional ones) when nothing is chosen.
  const firstOpen =
    steps.find((s) => s.step.required && !stepDone(s.items))?.step.id ??
    steps.find((s) => !stepDone(s.items))?.step.id ??
    null;
  const openId = expanded ?? firstOpen;

  const update = (fn: (c: CallRecord) => CallRecord) =>
    setCalls((prev) => prev.map((c) => (c.id === call.id ? fn(c) : c)));

  const toggle = (keys: string[], on: boolean, stepId: string) => {
    update((c) => {
      const set = new Set(c.checked);
      for (const k of keys) (on ? set.add(k) : set.delete(k));
      return { ...c, checked: [...set] };
    });
    // Finishing a step moves on to the next unfinished one.
    const s = steps.find((x) => x.step.id === stepId);
    if (on && s) {
      const after = new Set(checked);
      keys.forEach((k) => after.add(k));
      if (s.items.every((it) => after.has(it.key))) {
        const idx = steps.findIndex((x) => x.step.id === stepId);
        const next = steps.slice(idx + 1).find((x) => !x.items.every((it) => after.has(it.key)) && x.step.required);
        setExpanded(next?.step.id ?? null);
      }
    }
  };

  const startNew = () => {
    const c = newCall();
    setCalls((prev) => [c, ...prev].slice(0, MAX_CALLS));
    setCurrentId(c.id);
    setExpanded(null);
    setShowLines({});
    setConfirmFinish(false);
  };

  const finish = () => {
    if (missing.length && !confirmFinish) {
      setConfirmFinish(true);
      return;
    }
    update((c) => ({ ...c, finishedAt: new Date().toISOString() }));
    setConfirmFinish(false);
  };

  const pct = reqItems.length ? Math.round((reqDone / reqItems.length) * 100) : 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-col gap-2 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <div className="flex items-center gap-2">
          <select
            className="min-w-0 flex-1 truncate rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-900"
            value={call.id}
            onChange={(e) => {
              setCurrentId(e.target.value);
              setExpanded(null);
              setConfirmFinish(false);
            }}
            aria-label="Chọn cuộc gọi"
          >
            {calls.map((c, i) => (
              <option key={c.id} value={c.id}>
                {i === 0 ? "Mới nhất · " : ""}
                {timeLabel(c.startedAt)}
                {c.note ? ` · ${c.note}` : ""}
                {c.finishedAt ? " · ✓ xong" : ""}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={startNew}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
          >
            <PhoneCall className="h-3.5 w-3.5" aria-hidden /> Cuộc gọi mới
          </button>
        </div>
        <input
          value={call.note}
          onChange={(e) => update((c) => ({ ...c, note: e.target.value.slice(0, 80) }))}
          placeholder="Ghi chú ngắn (VD: KH mất thẻ) — để tìm lại cuộc gọi"
          className="w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900"
        />
        <div className="flex items-center gap-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
            <div
              className={`h-full transition-all ${pct === 100 ? "bg-emerald-500" : "bg-sky-500"}`}
              style={{ width: `${pct}%` }}
            />
          </div>
          <span className="shrink-0 text-[11px] font-medium text-zinc-500">
            {reqDone}/{reqItems.length} việc bắt buộc
          </span>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-8 pt-3">
        {call.finishedAt ? (
          <div className="mb-3 flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
            Đã hoàn tất lúc {timeLabel(call.finishedAt)}. Bấm “Cuộc gọi mới” cho khách tiếp theo.
          </div>
        ) : null}

        <ol className="flex flex-col gap-2">
          {steps.map(({ step, items }, si) => {
            const done = stepDone(items);
            const count = items.filter((it) => checked.has(it.key)).length;
            const open = openId === step.id;
            const lines = step.lines.filter((l) => !isKbCheckLine(l));
            return (
              <li
                key={step.id}
                className={`rounded-xl border transition ${
                  open
                    ? "border-sky-300 bg-white shadow-sm dark:border-sky-700 dark:bg-zinc-900"
                    : done
                      ? "border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/20"
                      : "border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900"
                }`}
              >
                <div className="flex items-center gap-2 px-3 py-2.5">
                  <button
                    type="button"
                    aria-label={done ? `Bỏ tick bước ${step.title}` : `Tick cả bước ${step.title}`}
                    onClick={() => toggle(items.map((it) => it.key), !done, step.id)}
                    className="shrink-0"
                  >
                    {done ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden />
                    ) : (
                      <Circle className="h-5 w-5 text-zinc-300 dark:text-zinc-600" aria-hidden />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpanded(open ? "__none" : step.id)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <span className={`truncate text-sm font-semibold ${done ? "text-emerald-800 dark:text-emerald-200" : "text-zinc-900 dark:text-zinc-100"}`}>
                      {si + 1}. {step.title}
                    </span>
                    {step.required ? (
                      <span className="shrink-0 rounded-full bg-red-50 px-1.5 py-px text-[10px] font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300">
                        Bắt buộc
                      </span>
                    ) : (
                      <span className="shrink-0 rounded-full bg-zinc-100 px-1.5 py-px text-[10px] font-medium text-zinc-500 dark:bg-zinc-800">
                        Khi cần
                      </span>
                    )}
                    <span className="ml-auto shrink-0 text-[11px] text-zinc-400">
                      {count}/{items.length}
                    </span>
                    {open ? (
                      <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
                    ) : (
                      <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
                    )}
                  </button>
                </div>

                {open ? (
                  <div className="flex flex-col gap-2 border-t border-zinc-100 px-3 pb-3 pt-2 dark:border-zinc-800">
                    <ul className="flex flex-col gap-1">
                      {items.map((it) => {
                        const on = checked.has(it.key);
                        return (
                          <li key={it.key}>
                            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800">
                              <input
                                type="checkbox"
                                className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600"
                                checked={on}
                                onChange={(e) => toggle([it.key], e.target.checked, step.id)}
                              />
                              <span className={`text-sm leading-snug ${on ? "text-zinc-400 line-through" : "text-zinc-800 dark:text-zinc-100"}`}>
                                {it.text}
                              </span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                    {lines.length ? (
                      <>
                        <button
                          type="button"
                          className="self-start text-xs font-medium text-sky-700 hover:underline dark:text-sky-300"
                          onClick={() => setShowLines((v) => ({ ...v, [step.id]: !(v[step.id] ?? true) }))}
                        >
                          {(showLines[step.id] ?? true) ? "Ẩn câu thoại" : `Xem câu thoại (${lines.length})`}
                        </button>
                        {(showLines[step.id] ?? true) ? (
                          <ul className="flex flex-col gap-2">
                            {lines.map((l, i) => (
                              <KbScriptLine key={`${step.id}-${i}`} text={l} agentName={script.agentName} />
                            ))}
                          </ul>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>

        {confirmFinish && missing.length ? (
          <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
            <p className="flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="h-4 w-4" aria-hidden /> Còn việc bắt buộc chưa tick:
            </p>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
              {missing.flatMap((m) => m.items.map((it) => <li key={it.key}>{m.title}: {it.text}</li>))}
            </ul>
            <p className="mt-2">Bấm “Hoàn tất” lần nữa nếu vẫn muốn kết thúc.</p>
          </div>
        ) : null}

        {!call.finishedAt ? (
          <button
            type="button"
            onClick={finish}
            className={`mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
              missing.length
                ? "border border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                : "bg-emerald-600 text-white hover:bg-emerald-700"
            }`}
          >
            <PhoneOff className="h-4 w-4" aria-hidden /> Hoàn tất cuộc gọi
          </button>
        ) : null}
      </div>
    </div>
  );
}
