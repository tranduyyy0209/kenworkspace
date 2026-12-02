/**
 * Verification helper for calls (KHCN rules from "Training buổi 6 – Quy trình xác thực").
 * Pure logic: decide how many questions of each type to ask from the voice score, then walk the
 * replacement rounds as the agent marks answers right/wrong.
 *
 * Replacement rules encoded (please double-check against the official document):
 * - 1 câu (tài chính): sai → 1 câu thay thế; vẫn sai → chuyển xác thực 3 thông tin.
 * - 2 câu (1 TC + 1 CN): 2/2 → OK · 1/2 → 1 câu thay thế (sai → chuyển 3 thông tin)
 *   · 0/2 → 2 câu thay thế (2/2 OK · 1/2 → thêm 1 câu, sai → thất bại · 0/2 → thất bại).
 * - 3 câu (2 TC + 1 CN): 3/3 → OK · 2/3 → 1 câu thay thế (sai → thất bại)
 *   · 1/3 → 2 câu thay thế · 0/3 → 3 câu thay thế; sau đó còn sai đúng 1 câu → thêm 1 câu cuối, còn lại → thất bại.
 */

export type KbVerifyType = "cn" | "tc";
export type KbVerifyQuestion = { id: string; type: KbVerifyType; text: string };

export const KB_VERIFY_TYPE_LABEL: Record<KbVerifyType, string> = { cn: "Cá nhân", tc: "Tài chính" };

/** CCCD/CMND question: mandatory personal question when a personal one is required. */
export function isIdQuestion(q: KbVerifyQuestion): boolean {
  return /cccd|cmnd|căn cước|giấy tờ tùy thân|gttt/i.test(q.text);
}

const LINE_RE = /^\s*(cn|tc|cá nhân|ca nhan|tài chính|tai chinh)\s*[:\-–|]\s*(.+)$/i;

/** One question per line: "CN: …" (cá nhân) or "TC: …" (tài chính). Other lines are ignored. */
export function parseVerifyBank(text: string): KbVerifyQuestion[] {
  const out: KbVerifyQuestion[] = [];
  const seen = new Set<string>();
  for (const raw of text.split("\n")) {
    const m = LINE_RE.exec(raw);
    if (!m) continue;
    const tag = m[1].toLowerCase();
    const type: KbVerifyType = tag === "cn" || tag.startsWith("cá") || tag.startsWith("ca") ? "cn" : "tc";
    const qText = m[2].trim().slice(0, 300);
    const key = `${type}:${qText.toLowerCase()}`;
    if (!qText || seen.has(key)) continue;
    seen.add(key);
    out.push({ id: `${type}${out.length}-${simpleHash(qText)}`, type, text: qText });
  }
  return out;
}

export function verifyBankToText(qs: KbVerifyQuestion[]): string {
  return qs.map((q) => `${q.type === "cn" ? "CN" : "TC"}: ${q.text}`).join("\n");
}

function simpleHash(s: string): string {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

export type KbVerifyInput = {
  score: number | null;
  recent1: number | null;
  recent2: number | null;
  noVoice: boolean;
  failToday: boolean;
};

export type KbVerifyMode = "tc1" | "tc1cn1" | "tc2cn1";

const MODE_TYPES: Record<KbVerifyMode, KbVerifyType[]> = {
  tc1: ["tc"],
  tc1cn1: ["tc", "cn"],
  tc2cn1: ["tc", "tc", "cn"],
};

export type KbVerifyDecision =
  | { kind: "incomplete"; rule: string }
  | { kind: "blocked"; rule: string }
  | { kind: "fail"; rule: string }
  | { kind: "success"; rule: string }
  | { kind: "ask"; mode: KbVerifyMode; rule: string };

export function decideVerify(inp: KbVerifyInput): KbVerifyDecision {
  if (inp.failToday) {
    return { kind: "blocked", rule: "Đã sai ≥ 3 lần trong ngày → tạm ngừng hỗ trợ qua tổng đài" };
  }
  if (inp.noVoice) {
    return { kind: "ask", mode: "tc2cn1", rule: "Chưa đăng ký mẫu giọng → 2 câu tài chính + 1 câu cá nhân (CCCD bắt buộc)" };
  }
  const s = inp.score;
  if (s === null || !Number.isFinite(s)) return { kind: "incomplete", rule: "Nhập điểm giọng hiện tại" };
  if (s < 55) return { kind: "fail", rule: "Điểm giọng < 55 → xác thực thất bại" };
  if (s >= 95) {
    const recent = [inp.recent1, inp.recent2].filter((x): x is number => x !== null && Number.isFinite(x));
    if (recent.length === 2 && recent.every((x) => x >= 90)) {
      return { kind: "success", rule: "≥ 95 và 2 lần gần nhất đều ≥ 90 → xác thực thành công, không cần hỏi" };
    }
    return {
      kind: "ask",
      mode: "tc1",
      rule:
        recent.length < 2
          ? "≥ 95 nhưng chưa đủ 2 lần gần nhất ≥ 90 (thiếu lịch sử) → 1 câu tài chính"
          : "≥ 95 nhưng 2 lần gần nhất có lần < 90 → 1 câu tài chính",
    };
  }
  if (s >= 85) return { kind: "ask", mode: "tc1cn1", rule: "85 – < 95 → 1 câu tài chính + 1 câu cá nhân (CCCD bắt buộc)" };
  return { kind: "ask", mode: "tc2cn1", rule: "55 – < 85 → 2 câu tài chính + 1 câu cá nhân (CCCD bắt buộc)" };
}

export type KbAsked = { qid: string | null; type: KbVerifyType; answer: boolean | null };
/** initial = first set · single = 1 replacement after exactly 1 wrong (1/2-question modes) · replace / final = later rounds. */
export type KbRoundKind = "initial" | "single" | "replace" | "final";
export type KbRound = { kind: KbRoundKind; note: string; asked: KbAsked[] };

export type KbVerifyState = {
  input: KbVerifyInput;
  mode: KbVerifyMode | null;
  rule: string;
  rounds: KbRound[];
  /** Question ids already used or skipped in this call (never picked again). */
  used: string[];
  outcome: "success" | "fail" | "blocked" | null;
};

export function emptyVerifyInput(): KbVerifyInput {
  return { score: null, recent1: null, recent2: null, noVoice: false, failToday: false };
}

/** Random unused question of a type; `preferId` puts a CCCD question first when available. */
function pick(bank: KbVerifyQuestion[], type: KbVerifyType, used: Set<string>, preferId: boolean): string | null {
  const pool = bank.filter((q) => q.type === type && !used.has(q.id));
  if (!pool.length) return null;
  const ids = preferId ? pool.filter(isIdQuestion) : [];
  const from = ids.length ? ids : pool;
  return from[Math.floor(Math.random() * from.length)].id;
}

function makeRound(
  bank: KbVerifyQuestion[],
  types: KbVerifyType[],
  used: Set<string>,
  kind: KbRoundKind,
  note: string,
  preferIdForCn: boolean,
): KbRound {
  const asked: KbAsked[] = types.map((type) => {
    const qid = pick(bank, type, used, preferIdForCn && type === "cn");
    if (qid) used.add(qid);
    return { qid, type, answer: null };
  });
  return { kind, note, asked };
}

/** Start (or restart) verification from the inputs. */
export function startVerify(bank: KbVerifyQuestion[], input: KbVerifyInput): KbVerifyState {
  const d = decideVerify(input);
  const base: KbVerifyState = { input, mode: null, rule: d.rule, rounds: [], used: [], outcome: null };
  if (d.kind === "success") return { ...base, outcome: "success" };
  if (d.kind === "fail") return { ...base, outcome: "fail" };
  if (d.kind === "blocked") return { ...base, outcome: "blocked" };
  if (d.kind === "incomplete") return base;
  const used = new Set<string>();
  const round = makeRound(bank, MODE_TYPES[d.mode], used, "initial", d.rule, d.mode !== "tc1");
  return { ...base, mode: d.mode, rounds: [round], used: [...used] };
}

/** Swap an unanswered question for another random one of the same type. */
export function swapQuestion(bank: KbVerifyQuestion[], st: KbVerifyState, roundIdx: number, askedIdx: number): KbVerifyState {
  const used = new Set(st.used);
  const a = st.rounds[roundIdx]?.asked[askedIdx];
  if (!a || a.answer !== null) return st;
  const qid = pick(bank, a.type, used, false);
  if (!qid) return st;
  used.add(qid);
  const rounds = st.rounds.map((r, ri) =>
    ri !== roundIdx ? r : { ...r, asked: r.asked.map((x, ai) => (ai === askedIdx ? { ...x, qid } : x)) },
  );
  return { ...st, rounds, used: [...used] };
}

/** Record an answer; when the round is complete, decide the outcome or open the next round. */
export function answerQuestion(
  bank: KbVerifyQuestion[],
  st: KbVerifyState,
  roundIdx: number,
  askedIdx: number,
  correct: boolean | null,
): KbVerifyState {
  if (roundIdx !== st.rounds.length - 1) return st; // only the current round can change
  let rounds = st.rounds.map((r, ri) =>
    ri !== roundIdx ? r : { ...r, asked: r.asked.map((x, ai) => (ai === askedIdx ? { ...x, answer: correct } : x)) },
  );
  const cur = rounds[roundIdx];
  if (cur.asked.some((x) => x.answer === null)) return { ...st, rounds, outcome: null };

  const wrong = cur.asked.filter((x) => x.answer === false);
  const n = cur.asked.length;
  if (!wrong.length) return { ...st, rounds, outcome: "success" };

  const used = new Set(st.used);
  const types = wrong.map((x) => x.type);
  let mode = st.mode;
  let outcome: KbVerifyState["outcome"] = null;
  if (cur.kind === "initial") {
    if (mode !== "tc2cn1" && wrong.length === 1) {
      rounds = [...rounds, makeRound(bank, types, used, "single", "Sai 1 câu → hỏi 1 câu thay thế cùng loại", false)];
    } else {
      rounds = [
        ...rounds,
        makeRound(bank, types, used, "replace", `Sai ${wrong.length}/${n} → hỏi ${wrong.length} câu thay thế cùng loại`, false),
      ];
    }
  } else if (cur.kind === "single") {
    mode = "tc2cn1";
    rounds = [
      ...rounds,
      makeRound(
        bank,
        MODE_TYPES.tc2cn1,
        used,
        "initial",
        "Câu thay thế vẫn sai → chuyển xác thực 3 thông tin (2 tài chính + 1 cá nhân, CCCD bắt buộc)",
        true,
      ),
    ];
  } else if (cur.kind === "replace" && wrong.length === 1 && n > 1) {
    rounds = [...rounds, makeRound(bank, types, used, "final", `Sai 1/${n} → hỏi thêm 1 câu thay thế (câu cuối)`, false)];
  } else {
    outcome = "fail";
  }
  return { ...st, mode, rounds, used: [...used], outcome };
}
