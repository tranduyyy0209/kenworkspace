"use client";

import { useEffect, useState } from "react";
import { ArrowUpToLine, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { KbCallChecklist } from "@/components/kb/KbCallChecklist";
import { parseVerifyBank, verifyBankToText } from "@/lib/kb-verify";
import { authFetch } from "@/lib/auth-context";
import {
  defaultKbCallScript,
  KB_NOTE_PREFIX,
  KB_NAME_TOKEN,
  KB_SCRIPT_MAX_STEPS,
  mergeStepText,
  type KbCallScript,
  type KbScriptStep,
} from "@/lib/kb-call-script";

const BTN =
  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50";
const BTN_PRIMARY = `${BTN} bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300`;
const BTN_GHOST = `${BTN} border border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800`;
const INPUT =
  "w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-500";

/** One workcode per line; blank lines and duplicates dropped. */
function parseWorkcodes(text: string): string[] {
  return [...new Set(text.split("\n").map((l) => l.trim()).filter(Boolean))];
}

/** Cached across open/close so the panel shows instantly the second time. */
let cachedScript: KbCallScript | null = null;

type Draft = {
  agentName: string;
  steps: { id: string; title: string; text: string; required: boolean }[];
  /** Verification questions, one per line "CN: …" / "TC: …". */
  bankText: string;
  bankOriginal: string;
  /** Workcodes, one per line. */
  workcodesText: string;
};

function toDraft(s: KbCallScript): Draft {
  return {
    agentName: s.agentName,
    steps: s.steps.map((st) => ({ id: st.id, title: st.title, text: st.lines.join("\n"), required: Boolean(st.required) })),
    bankText: verifyBankToText(s.verifyQuestions ?? []),
    bankOriginal: verifyBankToText(s.verifyQuestions ?? []),
    workcodesText: (s.workcodes ?? []).join("\n"),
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
    workcodes: parseWorkcodes(d.workcodesText),
  };
}


/** Side panel with the call script, step by step. Keys while open: 1–9 switch step, Esc closes. */
/** `className` lets the page place the panel (it is the first, wider column on large screens). */
export function KbCallScriptPanel({ onClose, className = "" }: { onClose: () => void; className?: string }) {
  const [script, setScript] = useState<KbCallScript | null>(cachedScript);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  /** Bumped by the header's trash button: the checklist starts over. */
  const [resetSignal, setResetSignal] = useState(0);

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
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, onClose]);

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
      setDraft(null);
    } catch {
      setSaveError("Mất kết nối, thử lại.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <aside
      className={`fixed inset-y-0 right-0 z-40 flex w-full flex-col border-l border-zinc-200 bg-zinc-50 shadow-2xl sm:w-[26rem] lg:sticky lg:inset-auto lg:top-4 lg:z-auto lg:max-h-[calc(100dvh-5rem)] lg:w-[29rem] lg:shrink-0 lg:self-start lg:overflow-hidden lg:rounded-xl lg:border lg:shadow-none dark:border-zinc-800 dark:bg-zinc-950 ${className}`}
      aria-label="Kịch bản cuộc gọi"
    >
      <div className="flex items-center justify-between gap-2 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Kịch bản cuộc gọi</h2>
        </div>
        <div className="flex items-center gap-1">
          {!editing && script ? (
            <button
              type="button"
              onClick={() => setResetSignal((n) => n + 1)}
              aria-label="Làm lại từ đầu"
              title="Làm lại từ đầu (khách mới)"
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
            >
              <Trash2 className="h-4 w-4" aria-hidden />
            </button>
          ) : null}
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
                {i > 0 ? (
                  <button
                    type="button"
                    aria-label={`Gộp bước ${st.title} vào bước trên`}
                    title="Gộp vào bước trên"
                    className="rounded p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800"
                    onClick={() => {
                      const prev = draft.steps[i - 1];
                      const merged = {
                        ...prev,
                        text: mergeStepText(prev.text, st.text),
                        required: prev.required || st.required,
                      };
                      setDraft({
                        ...draft,
                        steps: draft.steps.flatMap((x, j) => (j === i - 1 ? [merged] : j === i ? [] : [x])),
                      });
                    }}
                  >
                    <ArrowUpToLine className="h-4 w-4" aria-hidden />
                  </button>
                ) : null}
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
            Kho câu hỏi xác thực — dòng &ldquo;# Tên nhóm&rdquo; mở một nhóm (theo nhu cầu KH); mỗi câu 1 dòng, bắt đầu bằng &ldquo;CN:&rdquo; (cá nhân) hoặc &ldquo;TC:&rdquo; (tài chính)
            <textarea
              className={`${INPUT} mt-1 min-h-[140px] resize-y font-normal leading-relaxed`}
              placeholder={"# Vay\nCN: Số CCCD\nTC: Dư nợ vay hiện tại"}
              value={draft.bankText}
              onChange={(e) => setDraft({ ...draft, bankText: e.target.value })}
            />
            <span className="font-normal text-zinc-400">
              Nhận diện được {parseVerifyBank(draft.bankText).length} câu (
              {parseVerifyBank(draft.bankText).filter((q) => q.type === "cn").length} cá nhân,{" "}
              {parseVerifyBank(draft.bankText).filter((q) => q.type === "tc").length} tài chính)
            </span>
          </label>
          <label className="flex flex-col gap-1 rounded-xl border border-zinc-200 bg-white p-3 text-xs font-medium text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900">
            Danh sách workcode — mỗi dòng 1 workcode, AI chỉ chọn trong danh sách này
            <textarea
              className={`${INPUT} mt-1 min-h-[140px] resize-y font-normal leading-relaxed`}
              placeholder={"Khoản vay > XLNV > Tất toán khoản vay\nTài khoản > XLNV > Khóa tài khoản"}
              value={draft.workcodesText}
              onChange={(e) => setDraft({ ...draft, workcodesText: e.target.value })}
            />
            <span className="font-normal text-zinc-400">{parseWorkcodes(draft.workcodesText).length} workcode</span>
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
              onClick={() =>
                setDraft({ ...toDraft(defaultKbCallScript(draft.agentName || "Duy")), workcodesText: draft.workcodesText })
              }
            >
              Về mặc định
            </button>
          </div>
        </div>
      ) : (
        <>
          {warning || loadError ? (
            <p className="mx-4 mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              {warning || loadError}
            </p>
          ) : null}
          <KbCallChecklist script={script} resetSignal={resetSignal} />
        </>
      )}
    </aside>
  );
}
