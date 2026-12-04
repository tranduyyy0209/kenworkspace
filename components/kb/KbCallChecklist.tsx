"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, ChevronDown, ChevronRight, Circle } from "lucide-react";
import { KB_VERIFY_HINT_EVENT, type KbVerifyHint } from "@/components/kb/KbAskPanel";
import { KbScriptLine, KbScriptLineList } from "@/components/kb/KbScriptLine";
import { KbVerifyPanel } from "@/components/kb/KbVerifyPanel";
import { KbWorkcodeBox } from "@/components/kb/KbWorkcodeBox";
import { startVerify, verifyGroups, type KbVerifyState } from "@/lib/kb-verify";
import { fillAgentName, firstSpokenLineIndex, isKbCheckLine, kbCheckText, type KbCallScript, type KbScriptStep } from "@/lib/kb-call-script";

/**
 * Per-call checklist: every call gets its own record (kept in this browser, newest first).
 * Items come from "[ ]" lines of the call script; a step without items gets one implicit item whose
 * label is the step's first spoken line (that line is then not repeated below the checkbox).
 */

type CallRecord = {
  id: string;
  startedAt: string;
  note: string;
  /** Ticked item keys ("stepId::item text"). */
  checked: string[];
  finishedAt: string | null;
  /** Verification questions asked in this call. */
  verify?: KbVerifyState;
  /** Special case picked instead of asking questions (title of a "## " case). */
  special?: string | null;
  /** Verification opening line said: shows the "KH đồng ý / không đồng ý" options. */
  verifyAsked?: boolean;
  /** AI's view of the last question asked in the chat: does it need verification? */
  verifyHint?: KbVerifyHint;
  /** End-of-call workcode + one-line topic (AI suggestion, editable). */
  workcode?: string;
  topic?: string;
};

/**
 * Verification step: the "# … thành công" section only shows once the questions pass, and the
 * "# … thất bại" section only once they fail. Other sections always show.
 */
function verifyLinesFor(lines: string[], outcome: KbVerifyState["outcome"] | undefined): string[] {
  let show = true;
  return lines.filter((l) => {
    const t = l.trimStart();
    if (t.startsWith("# ")) {
      show = /thành công/i.test(t) ? outcome === "success" : /thất bại/i.test(t) ? outcome === "fail" : true;
    }
    return show;
  });
}

type SpecialCase = { title: string; lines: string[] };

/** Cases titled "Parent — Child" that share a parent are shown as one parent checkbox with child options. */
type CaseGroup = { parent: string | null; cases: SpecialCase[] };
const CASE_SEP = " — ";
function groupCases(cases: SpecialCase[]): CaseGroup[] {
  const out: CaseGroup[] = [];
  for (const c of cases) {
    const at = c.title.indexOf(CASE_SEP);
    const parent = at > 0 ? c.title.slice(0, at) : null;
    const last = out[out.length - 1];
    if (parent && last?.parent === parent) last.cases.push(c);
    else out.push({ parent, cases: [c] });
  }
  // A "parent" with a single case is just a normal case.
  return out.flatMap((g) => (g.parent && g.cases.length < 2 ? g.cases.map((c) => ({ parent: null, cases: [c] })) : [g]));
}

/**
 * Verification step: the "# … đặc biệt" section holds "## " cases (KH đã sai ≥ 3 lần, từ chối xác thực…)
 * that are picked before the questions — they skip verification.
 */
function splitSpecialCases(lines: string[]): { cases: SpecialCase[]; rest: string[] } {
  const cases: SpecialCase[] = [];
  const rest: string[] = [];
  let inSection = false;
  for (const l of lines) {
    const t = l.trimStart();
    if (t.startsWith("# ")) inSection = /đặc biệt/i.test(t);
    else if (inSection && t.startsWith("## ")) {
      cases.push({ title: t.slice(3).trim(), lines: [] });
      continue;
    } else if (inSection && cases.length) {
      cases[cases.length - 1].lines.push(l);
      continue;
    }
    if (!inSection) rest.push(l);
  }
  return { cases, rest };
}

/** "## " blocks (until the next heading) become toggle cases; everything else stays in `rest`. */
function extractCases(lines: string[]): { cases: SpecialCase[]; rest: string[] } {
  const cases: SpecialCase[] = [];
  const rest: string[] = [];
  let cur: SpecialCase | null = null;
  for (const l of lines) {
    const t = l.trimStart();
    if (t.startsWith("## ")) {
      cur = { title: t.slice(3).trim(), lines: [] };
      cases.push(cur);
    } else if (t.startsWith("#")) {
      cur = null;
      rest.push(l);
    } else if (cur) cur.lines.push(l);
    else rest.push(l);
  }
  return { cases, rest };
}

/** Verification step: the lines before the first success / failure section (opening line) go above the questions. */
function splitVerifyIntro(lines: string[]): { intro: string[]; rest: string[] } {
  const at = lines.findIndex((l) => /^\s*# .*(thành công|thất bại)/i.test(l));
  return at < 0 ? { intro: [], rest: lines } : { intro: lines.slice(0, at), rest: lines.slice(at) };
}

/** The step that shows the verification questions. */
function isVerifyStep(step: KbScriptStep): boolean {
  return step.id === "verify" || /xác thực/i.test(step.title);
}

const STORAGE_KEY = "kb-call-checklists-v1";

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

type Item = { key: string; text: string };

/**
 * `promoted`: for the verification step the spoken line that became the checkbox stays in `lines`
 * (the checkbox is drawn in its place); other steps drop it from `lines`.
 */
function stepItems(step: KbScriptStep, agentName: string): { items: Item[]; lines: string[]; promoted: string | null } {
  const items = step.lines
    .filter(isKbCheckLine)
    .map((l) => kbCheckText(fillAgentName(l, agentName)))
    .filter(Boolean)
    .map((text) => ({ key: `${step.id}::${text}`, text }));
  const lines = step.lines.filter((l) => !isKbCheckLine(l));
  if (items.length) return { items, lines, promoted: null };
  if (isVerifyStep(step)) {
    // The opening line of the "# … Hỏi xác thực" section (special cases may come before it).
    const from = Math.max(0, lines.findIndex((l) => /^\s*# .*hỏi xác thực/i.test(l)));
    const rel = firstSpokenLineIndex(lines.slice(from));
    const line = rel >= 0 ? lines[from + rel] : null;
    const text = line ? fillAgentName(line, agentName).trim() : step.title;
    return { items: [{ key: `${step.id}::__done`, text }], lines, promoted: line };
  }
  // No "[ ]" items: the first spoken line becomes the checkbox label.
  const first = firstSpokenLineIndex(lines);
  const text = first >= 0 ? fillAgentName(lines[first], agentName).trim() : step.title;
  return {
    items: [{ key: `${step.id}::__done`, text }],
    lines: first >= 0 ? lines.filter((_, i) => i !== first) : lines,
    promoted: null,
  };
}

export function KbCallChecklist({ script, resetSignal = 0 }: { script: KbCallScript; resetSignal?: number }) {
  /** Only one call is kept (survives a reload); the trash button resets it. */
  const [call, setCall] = useState<CallRecord>(() => loadCalls()[0] ?? newCall());
  /** Every step is open by default; this holds the ones the agent folded by hand. */
  const [closedSteps, setClosedSteps] = useState<string[]>([]);
  /** Script situation matched to the last chat question (lit up in its step). */
  const [caseHighlight, setCaseHighlight] = useState<{ stepId: string; title: string; at: number } | null>(null);
  const [showLines, setShowLines] = useState<Record<string, boolean>>({});
  /** Parent special case opened to show its child options. */
  const [openCaseGroup, setOpenCaseGroup] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([call]));
    } catch {
      /* storage full / disabled */
    }
  }, [call]);

  const checked = useMemo(() => new Set(call.checked), [call.checked]);

  const steps = useMemo(
    () => script.steps.map((s) => ({ step: s, ...stepItems(s, script.agentName) })),
    [script],
  );
  const stepDone = (items: Item[]) => items.every((it) => checked.has(it.key));

  const openStep = useCallback((id: string) => setClosedSteps((cur) => cur.filter((x) => x !== id)), []);
  const toggleStep = (id: string) =>
    setClosedSteps((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const update = (fn: (c: CallRecord) => CallRecord) => setCall(fn);

  const verifyStep = steps.find((s) => isVerifyStep(s.step));
  // The verification step is ticked only once a branch is finished: the questions ended (pass / fail)
  // or an ending case was picked (sai ≥ 3 lần, gọi sai số → con, KH không đồng ý…). Not on the way.
  const endingCases = useMemo(() => {
    if (!verifyStep) return new Set<string>();
    const sp = splitSpecialCases(verifyStep.lines);
    const ask = extractCases(splitVerifyIntro(sp.rest).intro);
    return new Set([...sp.cases, ...ask.cases].filter((c) => c.lines.some((l) => l.trim())).map((c) => c.title));
  }, [verifyStep]);
  const syncVerifyTick = useCallback(
    (c: CallRecord): CallRecord => {
      if (!verifyStep) return c;
      const keys = verifyStep.items.map((it) => it.key);
      const finished = Boolean(c.verify?.outcome) || (c.special ? endingCases.has(c.special) : false);
      const has = keys.every((k) => c.checked.includes(k));
      if (finished === has) return c;
      return { ...c, checked: finished ? [...new Set([...c.checked, ...keys])] : c.checked.filter((k) => !keys.includes(k)) };
    },
    [verifyStep, endingCases],
  );
  const updateVerify = (fn: (c: CallRecord) => CallRecord) => update((c) => syncVerifyTick(fn(c)));

  // Question asked in the chat → AI says whether it needs verification. "Cần" goes all the way to the
  // questions: opening line ticked, "KH đồng ý" picked, group chosen (if the AI matched one). Nothing is
  // changed when a case / verification is already under way. "Không cần" only shows the note.
  const { agreeTitle, cardTitle, noVerifyTitle } = useMemo(() => {
    if (!verifyStep) return { agreeTitle: null, cardTitle: null, noVerifyTitle: null };
    const sp = splitSpecialCases(verifyStep.lines);
    const ask = extractCases(splitVerifyIntro(sp.rest).intro);
    return {
      agreeTitle: ask.cases.find((c) => !c.lines.some((l) => l.trim()))?.title ?? null,
      // "KH hỏi về thẻ … → chuyển line"
      cardTitle: sp.cases.find((c) => /thẻ/i.test(c.title) && /chuyển/i.test(c.title))?.title ?? null,
      // "Không cần xác thực (chỉ tư vấn …)"
      noVerifyTitle: sp.cases.find((c) => /không cần xác thực/i.test(c.title))?.title ?? null,
    };
  }, [verifyStep]);
  const hintCtx = useRef({ agreeTitle, cardTitle, noVerifyTitle, bank: script.verifyQuestions ?? [], syncVerifyTick });
  useEffect(() => {
    hintCtx.current = { agreeTitle, cardTitle, noVerifyTitle, bank: script.verifyQuestions ?? [], syncVerifyTick };
  });
  useEffect(() => {
    const onHint = (e: Event) => {
      const hint = (e as CustomEvent<KbVerifyHint>).detail;
      if (!hint) return;
      const { agreeTitle: agree, cardTitle: card, noVerifyTitle: noVerify, bank, syncVerifyTick: sync } = hintCtx.current;
      // Matching "##" situation of another step (KH im lặng…): open that step and light the case up.
      const caseStep = hint.case
        ? steps.find((x) => !isVerifyStep(x.step) && x.lines.some((l) => l.trim().replace(/^#+\s*/, "") === hint.case && /^\s*##/.test(l)))
        : undefined;
      if (caseStep && hint.case) {
        openStep(caseStep.step.id);
        setShowLines((v) => ({ ...v, [caseStep.step.id]: true }));
        setCaseHighlight({ stepId: caseStep.step.id, title: hint.case, at: Date.now() });
      }
      if (hint.need === "skip") return;
      setCall((c) => {
        // A later question may change the verdict while only the AI's own pick (không cần / thẻ) is set;
        // once questions started or the agent picked another case, leave it alone.
        const aiPick = c.special === noVerify || c.special === card;
        const busy = Boolean(c.verify) || (Boolean(c.special) && !aiPick);
        if (busy) return { ...c, verifyHint: hint };
        // General advice only: pick "Không cần xác thực" (ends the step).
        if (hint.need === "no") return noVerify ? sync({ ...c, verifyHint: hint, special: noVerify }) : { ...c, verifyHint: hint };
        // Card matters: pick the "→ chuyển line" case (ends the step).
        if (hint.need === "card") return card ? sync({ ...c, verifyHint: hint, special: card }) : { ...c, verifyHint: hint };
        const group = hint.group && verifyGroups(bank).includes(hint.group) ? hint.group : null;
        return sync({
          ...c,
          verifyHint: hint,
          verifyAsked: true,
          special: agree,
          verify: group ? startVerify(bank, group) : c.verify,
        });
      });
      if (verifyStep) openStep(verifyStep.step.id);
    };
    window.addEventListener(KB_VERIFY_HINT_EVENT, onHint);
    return () => window.removeEventListener(KB_VERIFY_HINT_EVENT, onHint);
  }, [verifyStep, openStep, steps]);

  const setVerify = useCallback(
    (next: KbVerifyState) => {
      setCall((c) => syncVerifyTick({ ...c, verify: next }));
      // Keep the step open so the success / failure lines appear right away.
      if (next.outcome && verifyStep) openStep(verifyStep.step.id);
    },
    [verifyStep, syncVerifyTick, openStep],
  );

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
        if (next) openStep(next.step.id);
      }
    }
  };

  /** Wipe every tick / verification and start over (next customer). */
  const reset = () => {
    setCall(newCall());
    setClosedSteps([]);
    setCaseHighlight(null);
    setShowLines({});
    setOpenCaseGroup(null);
  };

  // Quick note grows with its text (never hides lines; scrolls only past max-h-48).
  const noteRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = noteRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(Math.max(el.scrollHeight + 2, 52), 192)}px`;
  }, [call.note]);

  // Trash button lives in the panel header: each click bumps `resetSignal`.
  const lastReset = useRef(resetSignal);
  useEffect(() => {
    if (lastReset.current === resetSignal) return;
    lastReset.current = resetSignal;
    reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetSignal]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-col gap-2 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <textarea
          ref={noteRef}
          value={call.note}
          onChange={(e) => update((c) => ({ ...c, note: e.target.value.slice(0, 1000) }))}
          rows={2}
          placeholder="Note nhanh: tên KH, CCCD, SĐT…"
          aria-label="Note nhanh về khách"
          className="max-h-48 w-full resize-none overflow-y-auto rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs leading-relaxed outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900"
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-8 pt-3">
        <ol className="flex flex-col gap-2">
          {steps.map(({ step, items, lines: allLines, promoted }, si) => {
            const special = isVerifyStep(step) ? splitSpecialCases(allLines) : null;
            const verify = special ? splitVerifyIntro(special.rest) : null;
            const asking = verify ? extractCases(verify.intro) : null;
            const pickedCase = special?.cases.find((c) => c.title === call.special) ?? null;
            const askingCase = asking?.cases.find((c) => c.title === call.special) ?? null;
            const caseToggle = (c: SpecialCase, label = c.title) => {
              const on = c.title === call.special;
              return (
                <button
                  key={c.title}
                  type="button"
                  onClick={() => updateVerify((x) => ({ ...x, special: on ? null : c.title }))}
                  className={`flex items-start gap-2 rounded-lg border px-2.5 py-1.5 text-left text-sm transition ${
                    on
                      ? "border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-100"
                      : "border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  }`}
                >
                  <input type="checkbox" readOnly checked={on} tabIndex={-1} className="mt-0.5 h-4 w-4 shrink-0 accent-amber-600" />
                  <span className="leading-snug">{label}</span>
                </button>
              );
            };
            const caseGroups = (cases: SpecialCase[]) => (
              <div className="flex flex-col gap-1.5">
                {groupCases(cases).map((g) => {
                  if (!g.parent) return caseToggle(g.cases[0]);
                  const parent = g.parent;
                  const picked = g.cases.some((c) => c.title === call.special);
                  const expanded = picked || openCaseGroup === parent;
                  return (
                    <div key={parent} className="flex flex-col gap-1.5">
                      <button
                        type="button"
                        aria-expanded={expanded}
                        onClick={() => {
                          if (picked) updateVerify((x) => ({ ...x, special: null }));
                          setOpenCaseGroup(expanded ? null : parent);
                        }}
                        className={`flex items-start gap-2 rounded-lg border px-2.5 py-1.5 text-left text-sm transition ${
                          expanded
                            ? "border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-100"
                            : "border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                        }`}
                      >
                        <input type="checkbox" readOnly checked={expanded} tabIndex={-1} className="mt-0.5 h-4 w-4 shrink-0 accent-amber-600" />
                        <span className="leading-snug">{parent}</span>
                      </button>
                      {expanded ? (
                        <div className="ml-6 flex flex-col gap-1.5">
                          {g.cases.map((c) => caseToggle(c, c.title.slice(parent.length + CASE_SEP.length)))}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            );
            const caseLines = (c: SpecialCase) => (
              <ul className="flex flex-col gap-2">
                {c.lines.map((l, i) => (
                  <KbScriptLine key={`${step.id}-case-${i}`} text={l} agentName={script.agentName} />
                ))}
              </ul>
            );
            const lines = verify ? verifyLinesFor(verify.rest, pickedCase || askingCase?.lines.length || (asking?.cases.length && !askingCase) ? null : call.verify?.outcome) : allLines;
            const checkList = (
              <ul className="flex flex-col gap-1">
                {items.filter((it) => it.text).map((it) => {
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
            );
            const done = stepDone(items);
            const count = items.filter((it) => checked.has(it.key)).length;
            const open = !closedSteps.includes(step.id);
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
                    onClick={() => toggleStep(step.id)}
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
                    {verify && asking ? (
                      <>
                        {/* Special cases first: picking one ends verification (no questions). */}
                        {special?.cases.length ? caseGroups(special.cases) : null}
                        {pickedCase ? (
                          caseLines(pickedCase)
                        ) : (
                          <>
                            {/* Opening line as the step's checkbox; cases at the same level (KH từ chối…); then the questions. */}
                            {(() => {
                              const at = promoted ? asking.rest.indexOf(promoted) : -1;
                              const before = at >= 0 ? asking.rest.slice(0, at) : asking.rest;
                              const after = at >= 0 ? asking.rest.slice(at + 1) : [];
                              const list = (part: string[], k: string) =>
                                part.length ? (
                                  <ul key={k} className="flex flex-col gap-2">
                                    {part.map((l, i) => (
                                      <KbScriptLine key={`${step.id}-${k}-${i}`} text={l} agentName={script.agentName} />
                                    ))}
                                  </ul>
                                ) : null;
                              return (
                                <>
                                  {list(before, "before")}
                                  {(() => {
                                    // Opening line = parent toggle (does not finish the step): shows the agree / refuse options.
                                    const childPicked = asking.cases.some((c) => c.title === call.special);
                                    const askedOpen = Boolean(call.verifyAsked) || childPicked;
                                    const label = items[0]?.text ?? "";
                                    return (
                                      <>
                                        <button
                                          type="button"
                                          aria-expanded={askedOpen}
                                          onClick={() =>
                                            updateVerify((x) => ({
                                              ...x,
                                              verifyAsked: !askedOpen,
                                              special: askedOpen && childPicked ? null : x.special,
                                            }))
                                          }
                                          className="flex items-start gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800"
                                        >
                                          <input type="checkbox" readOnly checked={askedOpen} tabIndex={-1} className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600" />
                                          <span className="text-sm leading-snug text-zinc-800 dark:text-zinc-100">{label}</span>
                                        </button>
                                        {askedOpen && asking.cases.length ? <div className="ml-6">{caseGroups(asking.cases)}</div> : null}
                                      </>
                                    );
                                  })()}
                                  {list(after, "after")}
                                </>
                              );
                            })()}
                            {/* A case with its own lines (KH không đồng ý) shows them; an empty one (KH đồng ý) opens the questions.
                                Without any case in the script the questions show straight away. */}
                            {askingCase?.lines.length ? (
                              caseLines(askingCase)
                            ) : askingCase || !asking.cases.length ? (
                              <KbVerifyPanel
                                bank={script.verifyQuestions ?? []}
                                state={call.verify}
                                onChange={setVerify}
                                suggestedGroup={call.verifyHint?.need === "yes" ? call.verifyHint.group : null}
                              />
                            ) : null}
                          </>
                        )}
                      </>
                    ) : (
                      checkList
                    )}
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
                          <KbScriptLineList
                            lines={lines}
                            agentName={script.agentName}
                            idPrefix={step.id}
                            highlight={caseHighlight?.stepId === step.id ? caseHighlight : null}
                          />
                        ) : null}
                      </>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>

        <KbWorkcodeBox
          value={{ workcode: call.workcode ?? "", topic: call.topic ?? "" }}
          onChange={(v) => update((c) => ({ ...c, workcode: v.workcode, topic: v.topic }))}
          workcodes={script.workcodes ?? []}
          note={call.note}
        />
      </div>
    </div>
  );
}
