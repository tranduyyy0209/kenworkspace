/**
 * Verification helper for calls (no voice score). The bank is split into groups by the customer's
 * need (TK/tiết kiệm, Vay, DN, eBank…). The agent picks the group; 3 questions are asked in list order:
 * the group's first (ID: CCCD / Mã số thuế — wrong fails at once) + the next 2. A wrong answer on those
 * 2 is replaced by the next question in the list; a 3rd wrong answer fails.
 */

export type KbVerifyType = "cn" | "tc";
export type KbVerifyQuestion = { id: string; type: KbVerifyType; text: string; group?: string };

export const KB_VERIFY_TYPE_LABEL: Record<KbVerifyType, string> = { cn: "Cá nhân", tc: "Tài chính" };

const LINE_RE = /^\s*(cn|tc|cá nhân|ca nhan|tài chính|tai chinh)\s*[:\-–|]\s*(.+)$/i;
const GROUP_RE = /^\s*#+\s*(.+?)\s*$/;

/**
 * One question per line: "CN: …" (cá nhân) or "TC: …" (tài chính).
 * A line "# Tên nhóm" starts a group; the questions below it belong to that group. Other lines are ignored.
 */
export function parseVerifyBank(text: string): KbVerifyQuestion[] {
  const out: KbVerifyQuestion[] = [];
  const seen = new Set<string>();
  let group: string | undefined;
  for (const raw of text.split("\n")) {
    const g = GROUP_RE.exec(raw);
    if (g) {
      group = g[1].slice(0, 80);
      continue;
    }
    const m = LINE_RE.exec(raw);
    if (!m) continue;
    const tag = m[1].toLowerCase();
    const type: KbVerifyType = tag === "cn" || tag.startsWith("cá") || tag.startsWith("ca") ? "cn" : "tc";
    const qText = m[2].trim().slice(0, 300);
    const key = `${group ?? ""}:${type}:${qText.toLowerCase()}`;
    if (!qText || seen.has(key)) continue;
    seen.add(key);
    out.push({ id: `${type}${out.length}-${simpleHash(key)}`, type, text: qText, ...(group ? { group } : {}) });
  }
  return out;
}

export function verifyBankToText(qs: KbVerifyQuestion[]): string {
  const lines: string[] = [];
  let group: string | undefined;
  for (const q of qs) {
    if (q.group && q.group !== group) {
      if (lines.length) lines.push("");
      lines.push(`# ${q.group}`);
    }
    group = q.group;
    lines.push(`${q.type === "cn" ? "CN" : "TC"}: ${q.text}`);
  }
  return lines.join("\n");
}

/** Group names in bank order (empty when the bank has no groups). */
export function verifyGroups(bank: KbVerifyQuestion[]): string[] {
  return [...new Set(bank.map((q) => q.group).filter((g): g is string => Boolean(g)))];
}

function simpleHash(s: string): string {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** Questions asked after the ID question. */
export const KB_VERIFY_EXTRA = 2;
/** Wrong answers allowed on the extra questions (each one is replaced by the next); one more fails. */
export const KB_VERIFY_MAX_WRONG = 2;

/** asked[0] is the ID question (first of the group: CCCD, or Mã số thuế for DN) — wrong there fails at once. */
export type KbAsked = { qid: string; answer: boolean | null };

export type KbVerifyState = {
  /** Group chosen from the customer's need (null = bank without groups). */
  group: string | null;
  /** Always 3 slots: ID question + 2 extra. A wrong extra is replaced in place by the next question. */
  asked: KbAsked[];
  /** Wrong answers on the extra questions so far. */
  wrong?: number;
  /** Question ids already shown in this call (never picked again). */
  used: string[];
  outcome: "success" | "fail" | null;
};

function pool(bank: KbVerifyQuestion[], group: string | null): KbVerifyQuestion[] {
  return group ? bank.filter((q) => q.group === group) : bank;
}

/** Next unused question of the group, in the order of the list. */
function pick(bank: KbVerifyQuestion[], group: string | null, used: Set<string>): string | null {
  return pool(bank, group).find((q) => !used.has(q.id))?.id ?? null;
}

/** New verification: the group's first question (ID) + the next 2 in list order. */
export function startVerify(bank: KbVerifyQuestion[], group: string | null): KbVerifyState {
  const used = new Set<string>();
  const asked: KbAsked[] = [];
  for (let i = 0; i < 1 + KB_VERIFY_EXTRA; i++) {
    const qid = pick(bank, group, used);
    if (!qid) break;
    used.add(qid);
    asked.push({ qid, answer: null });
  }
  return { group, asked, wrong: 0, used: [...used], outcome: null };
}

/** Questions the group can still supply. */
export function verifyQuestionsLeft(bank: KbVerifyQuestion[], st: KbVerifyState): number {
  const used = new Set(st.used);
  return pool(bank, st.group).filter((q) => !used.has(q.id)).length;
}

function replaceAt(bank: KbVerifyQuestion[], st: KbVerifyState, idx: number): { asked: KbAsked[]; used: string[] } | null {
  const used = new Set(st.used);
  const qid = pick(bank, st.group, used);
  if (!qid) return null;
  used.add(qid);
  return { asked: st.asked.map((x, i) => (i === idx ? { qid, answer: null } : x)), used: [...used] };
}

/** Swap an unanswered extra question for the next one in the list (KH không nhớ / câu không phù hợp). */
export function swapQuestion(bank: KbVerifyQuestion[], st: KbVerifyState, idx: number): KbVerifyState {
  const a = st.asked[idx];
  if (idx === 0 || !a || a.answer !== null || st.outcome) return st;
  const r = replaceAt(bank, st, idx);
  return r ? { ...st, ...r } : st;
}

/**
 * Mark an answer. ID question wrong → fail. Extra question wrong → replaced by the next one;
 * the 3rd wrong extra → fail. All 3 slots correct → success.
 */
export function answerQuestion(bank: KbVerifyQuestion[], st: KbVerifyState, idx: number, correct: boolean): KbVerifyState {
  const a = st.asked[idx];
  if (!a || a.answer !== null || st.outcome) return st;
  const mark = (asked: KbAsked[]) => asked.map((x, i) => (i === idx ? { ...x, answer: correct } : x));

  if (correct) {
    const asked = mark(st.asked);
    return { ...st, asked, outcome: asked.every((x) => x.answer === true) ? "success" : null };
  }
  if (idx === 0) return { ...st, asked: mark(st.asked), outcome: "fail" };

  const wrong = (st.wrong ?? 0) + 1;
  if (wrong > KB_VERIFY_MAX_WRONG) return { ...st, asked: mark(st.asked), wrong, outcome: "fail" };
  const r = replaceAt(bank, st, idx);
  // No question left in the group: keep the wrong answer visible (panel says the bank ran out).
  return r ? { ...st, ...r, wrong } : { ...st, asked: mark(st.asked), wrong };
}
