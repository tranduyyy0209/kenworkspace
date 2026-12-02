"use client";

import { useEffect, useState } from "react";
import { Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { KbScriptLine } from "@/components/kb/KbScriptLine";
import { KbCallChecklist } from "@/components/kb/KbCallChecklist";
import { parseVerifyBank, verifyBankToText } from "@/lib/kb-verify";
import { authFetch } from "@/lib/auth-context";
import {
  defaultKbCallScript,
  KB_NOTE_PREFIX,
  KB_NAME_TOKEN,
  KB_SCRIPT_MAX_STEPS,
  type KbCallScript,
  type KbScriptStep,
} from "@/lib/kb-call-script";

const BTN =
  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50";
const BTN_PRIMARY = `${BTN} bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300`;
const BTN_GHOST = `${BTN} border border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800`;
const INPUT =
  "w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-500";

/** Cached across open/close so the panel shows instantly the second time. */
let cachedScript: KbCallScript | null = null;

type Draft = {
  agentName: string;
  steps: { id: string; title: string; text: string; required: boolean }[];
  /** Verification questions, one per line "CN: …" / "TC: …". */
  bankText: string;
  bankOriginal: string;
};

function toDraft(s: KbCallScript): Draft {
  return {
    agentName: s.agentName,
    steps: s.steps.map((st) => ({ id: st.id, title: st.title, text: st.lines.join("\n"), required: Boolean(st.required) })),
    bankText: verifyBankToText(s.verifyQuestions ?? []),
    bankOriginal: verifyBankToText(s.verifyQuestions ?? []),
  };
}

function fromDraft(d: Draft): KbCallScript {
  return {
    agentName: d.agentName.trim(),
    steps: d.steps
      .map((st) => ({
        id: st.id,
        title: st.title.trim(),
        required: st.required,
        lines: st.text
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean),
      }))
      .filter((st) => st.title || st.lines.length) as KbScriptStep[],
    verifyQuestions: parseVerifyBank(d.bankText),
  };
}


/** Side panel with the call script, step by step. Keys while open: 1–9 switch step, Esc closes. */
export function KbCallScriptPanel({ onClose }: { onClose: () => void }) {
  const [script, setScript] = useState<KbCallScript | null>(cachedScript);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  /** "checklist" = tick through the current call; "lookup" = browse the script by step. */
  const [mode, setMode] = useState<"checklist" | "lookup">(() => {
    try {
      return localStorage.getItem("kb-script-mode") === "lookup" ? "lookup" : "checklist";
    } catch {
      return "checklist";
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("kb-script-mode", mode);
    } catch {
      /* ignore */
    }
  }, [mode]);

  /** Latest saved script from the server (null on failure). */
  const fetchLatest = async (): Promise<KbCallScript | null> => {
    try {
      const res = await authFetch("/api/kb/script");
      const j = (await res.json().catch(() => ({}))) as { script?: KbCallScript };
      return res.ok && j.script ? j.script : null;
    } catch {
      return null;
    }
  };

  /** Always edit the newest version, so an old copy in this tab can't overwrite newer changes. */
  const startEdit = async () => {
    setSaveError(null);
    setOpening(true);
    const latest = await fetchLatest();
    setOpening(false);
    const base = latest ?? script;
    if (!base) return;
    if (latest) {
      cachedScript = latest;
      setScript(latest);
    }
    setDraft(toDraft(base));
  };

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await authFetch("/api/kb/script");
        const j = (await res.json().catch(() => ({}))) as { script?: KbCallScript; warning?: string; error?: string };
        if (cancelled) return;
        if (!res.ok || !j.script) {
          setLoadError(j.error || "Không tải được kịch bản.");
          if (!cachedScript) setScript(defaultKbCallScript());
          return;
        }
        cachedScript = j.script;
        setScript(j.script);
        setWarning(j.warning ?? null);
      } catch {
        if (!cancelled) {
          setLoadError("Mất kết nối, đang dùng kịch bản mặc định.");
          if (!cachedScript) setScript(defaultKbCallScript());
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const editing = draft !== null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !editing) {
        onClose();
        return;
      }
      const t = e.target as HTMLElement | null;
      if (editing || mode !== "lookup" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const n = Number(e.key);
      if (n >= 1 && n <= 9 && script && n <= script.steps.length) setActive(n - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, mode, onClose, script]);

  const save = async () => {
    if (!draft) return;
    const next = fromDraft(draft);
    if (next.steps.some((s) => !s.title)) {
      setSaveError("Mỗi bước cần có tên.");
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const res = await authFetch("/api/kb/script", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        // Only send the question bank when it changed (saving the script must work before the bank column exists).
        body: JSON.stringify({
          ...next,
          verifyQuestions: draft.bankText.trim() !== draft.bankOriginal.trim() ? next.verifyQuestions : undefined,
          baseUpdatedAt: script?.updatedAt ?? null,
        }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string; updatedAt?: string };
      if (!res.ok) {
        setSaveError(j.error || "Không lưu được kịch bản.");
        return;
      }
      const saved = { ...next, updatedAt: j.updatedAt ?? null };
      cachedScript = saved;
      setScript(saved);
      setWarning(null);
      setActive((a) => Math.min(a, Math.max(0, next.steps.length - 1)));
      setDraft(null);
    } catch {
      setSaveError("Mất kết nối, thử lại.");
    } finally {
      setSaving(false);
    }
  };

  const step = script?.steps[active];

  return (
    <aside
      className="fixed inset-y-0 right-0 z-40 flex w-full flex-col border-l border-zinc-200 bg-zinc-50 shadow-2xl sm:w-[26rem] lg:sticky lg:inset-auto lg:top-4 lg:z-auto lg:max-h-[calc(100dvh-5rem)] lg:w-[22rem] lg:shrink-0 lg:self-start lg:overflow-hidden lg:rounded-xl lg:border lg:shadow-none dark:border-zinc-800 dark:bg-zinc-950"
      aria-label="Kịch bản cuộc gọi"
    >
      <div className="flex items-center justify-between gap-2 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Kịch bản cuộc gọi</h2>
          {!editing ? (
            <div className="mt-1 inline-flex rounded-lg bg-zinc-200/70 p-0.5 text-[11px] font-medium dark:bg-zinc-800">
              {(
                [
                  ["checklist", "Checklist cuộc gọi"],
                  ["lookup", "Tra cứu"],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`rounded-md px-2 py-0.5 transition ${
                    mode === m
                      ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-100"
                      : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <div className="flex items-center gap-1">
          {!editing && script ? (
            <button
              type="button"
              className={BTN_GHOST}
              disabled={opening}
              onClick={() => void startEdit()}
            >
              {opening ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Pencil className="h-3.5 w-3.5" aria-hidden />}{" "}
              Sửa
            </button>
          ) : null}
          <button
            type="button"
            aria-label="Đóng"
            className="rounded p-1.5 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700 dark:hover:bg-zinc-800"
            onClick={onClose}
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
      </div>

      {!script ? (
        <div className="flex flex-1 items-center justify-center text-zinc-400">
          <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
        </div>
      ) : editing && draft ? (
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
          <label className="text-xs font-medium text-zinc-500">
            Tên của bạn (thay vào {KB_NAME_TOKEN})
            <input
              className={`${INPUT} mt-1`}
              value={draft.agentName}
              onChange={(e) => setDraft({ ...draft, agentName: e.target.value })}
            />
          </label>
          <p className="text-xs text-zinc-500">
            Mỗi dòng là một câu. Gõ {KB_NAME_TOKEN} ở chỗ cần điền tên. Dòng bắt đầu bằng [ ] là việc cần tick trong checklist. Dòng bắt đầu bằng {KB_NOTE_PREFIX} là lời nhắc cho bạn
            (không phải câu nói với khách). Dòng bắt đầu bằng # là tiêu đề nhóm, ## là nhãn tình huống.
          </p>
          {draft.steps.map((st, i) => (
            <div key={st.id} className="flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-700 dark:bg-zinc-900">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-zinc-400">{i + 1}</span>
                <input
                  className={INPUT}
                  value={st.title}
                  placeholder="Tên bước"
                  onChange={(e) =>
                    setDraft({ ...draft, steps: draft.steps.map((x) => (x.id === st.id ? { ...x, title: e.target.value } : x)) })
                  }
                />
                <button
                  type="button"
                  aria-label={`Xoá bước ${st.title}`}
                  className="rounded p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                  onClick={() => setDraft({ ...draft, steps: draft.steps.filter((x) => x.id !== st.id) })}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              </div>
              <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300">
                <input
                  type="checkbox"
                  checked={st.required}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      steps: draft.steps.map((x) => (x.id === st.id ? { ...x, required: e.target.checked } : x)),
                    })
                  }
                />
                Bước bắt buộc (cuộc gọi nào cũng phải làm)
              </label>
              <textarea
                className={`${INPUT} min-h-[96px] resize-y leading-relaxed`}
                value={st.text}
                onChange={(e) =>
                  setDraft({ ...draft, steps: draft.steps.map((x) => (x.id === st.id ? { ...x, text: e.target.value } : x)) })
                }
              />
            </div>
          ))}
          {draft.steps.length < KB_SCRIPT_MAX_STEPS ? (
            <button
              type="button"
              className={`${BTN_GHOST} self-start`}
              onClick={() =>
                setDraft({
                  ...draft,
                  steps: [...draft.steps, { id: `s${Date.now().toString(36)}`, title: "", text: "", required: false }],
                })
              }
            >
              <Plus className="h-4 w-4" aria-hidden /> Thêm bước
            </button>
          ) : null}
          <label className="flex flex-col gap-1 rounded-xl border border-zinc-200 bg-white p-3 text-xs font-medium text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900">
            Kho câu hỏi xác thực — mỗi dòng 1 câu, bắt đầu bằng "CN:" (cá nhân) hoặc "TC:" (tài chính)
            <textarea
              className={`${INPUT} mt-1 min-h-[140px] resize-y font-normal leading-relaxed`}
              placeholder={"CN: Anh/chị cho em xin số CCCD ạ?\nTC: Hạn mức thẻ tín dụng của anh/chị là bao nhiêu ạ?"}
              value={draft.bankText}
              onChange={(e) => setDraft({ ...draft, bankText: e.target.value })}
            />
            <span className="font-normal text-zinc-400">
              Nhận diện được {parseVerifyBank(draft.bankText).length} câu (
              {parseVerifyBank(draft.bankText).filter((q) => q.type === "cn").length} cá nhân,{" "}
              {parseVerifyBank(draft.bankText).filter((q) => q.type === "tc").length} tài chính)
            </span>
          </label>
          {saveError ? <p className="text-sm text-red-600 dark:text-red-400">{saveError}</p> : null}
          <div className="sticky bottom-0 -mx-4 flex gap-2 border-t border-zinc-200 bg-zinc-50 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950">
            <button type="button" className={BTN_PRIMARY} disabled={saving} onClick={() => void save()}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
              Lưu
            </button>
            <button type="button" className={BTN_GHOST} disabled={saving} onClick={() => setDraft(null)}>
              Huỷ
            </button>
            <button
              type="button"
              className="ml-auto text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
              disabled={saving}
              onClick={() => setDraft(toDraft(defaultKbCallScript(draft.agentName || "Duy")))}
            >
              Về mặc định
            </button>
          </div>
        </div>
      ) : mode === "checklist" ? (
        <KbCallChecklist script={script} />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Step picker stays put; only the lines below scroll. */}
          <div className="flex shrink-0 flex-col gap-2 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
            {warning || loadError ? (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                {warning || loadError}
              </p>
            ) : null}
            {script.steps.length ? (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {script.steps.map((st, i) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setActive(i)}
                      className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                        i === active
                          ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                          : "bg-white text-zinc-600 ring-1 ring-zinc-200 hover:bg-zinc-100 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-zinc-700"
                      }`}
                    >
                      <span className="mr-1 opacity-50">{i + 1}</span>
                      {st.title}
                      {st.required ? (
                        <span className="ml-0.5 text-red-500" title="Bắt buộc" aria-label="bắt buộc">
                          *
                        </span>
                      ) : null}
                    </button>
                  ))}
                </div>
                {step ? (
                  <div className="flex items-center gap-2 pt-1">
                    <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                      <span className="mr-1.5 text-zinc-400">{active + 1}.</span>
                      {step.title}
                    </h3>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        step.required
                          ? "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300"
                          : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"
                      }`}
                    >
                      {step.required ? "Bắt buộc" : "Khi cần"}
                    </span>
                  </div>
                ) : null}
              </>
            ) : null}
          </div>
          <div key={step?.id ?? "none"} className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 pt-3">
            {!script.steps.length ? (
              <p className="text-sm text-zinc-500">Chưa có bước nào. Bấm Sửa để soạn kịch bản.</p>
            ) : step && step.lines.length ? (
              <ul className="flex flex-col gap-2">
                {step.lines.map((l, i) => (
                  <KbScriptLine key={`${step.id}-${i}`} text={l} agentName={script.agentName} />
                ))}
              </ul>
            ) : (
              <p className="text-sm text-zinc-500">Bước này chưa có câu nào. Bấm Sửa để thêm.</p>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
