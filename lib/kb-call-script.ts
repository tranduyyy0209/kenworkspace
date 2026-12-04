import type { KbVerifyQuestion } from "@/lib/kb-verify";

/** Call script shown beside the work KB ("Kịch bản cuộc gọi"). Shared by `/api/kb/script` and the panel. */

export type KbScriptStep = {
  id: string;
  title: string;
  lines: string[];
  /** Must happen in every call (QA). Steps without it are situational. */
  required?: boolean;
};

export type KbCallScript = {
  agentName: string;
  steps: KbScriptStep[];
  /** Version of the saved row (null = never saved). Sent back on save to avoid overwriting newer edits. */
  updatedAt?: string | null;
  /** Verification question bank (CN = cá nhân, TC = tài chính). */
  verifyQuestions?: KbVerifyQuestion[];
  /** Workcodes picked after a call (one per entry, e.g. "Khoản vay > XLNV > Tất toán khoản vay"). */
  workcodes?: string[];
};

/** A line starting with this is a reminder for the agent (not said to the customer). */
export const KB_NOTE_PREFIX = ">";

export function isKbNoteLine(line: string): boolean {
  return line.trimStart().startsWith(KB_NOTE_PREFIX);
}

/** "[ ] text" = an item to tick in the per-call checklist. */
const CHECK_RE = /^\s*\[\s?\]\s*/;

export function isKbCheckLine(line: string): boolean {
  return CHECK_RE.test(line);
}

export function kbCheckText(line: string): string {
  return line.replace(CHECK_RE, "").trim();
}

/** Index of the first line said to the customer (not a "[ ]" item, ">" note or "#" heading); -1 if none. */
export function firstSpokenLineIndex(lines: string[]): number {
  return lines.findIndex((l) => l.trim() && !isKbCheckLine(l) && !isKbNoteLine(l) && !l.trimStart().startsWith("#"));
}

/**
 * Text of two steps merged into one. A step without "[ ]" items is ticked via its first spoken line,
 * so that line becomes a "[ ]" item to keep the same checkbox after merging.
 */
export function mergeStepText(a: string, b: string): string {
  const asItems = (text: string) => {
    const lines = text.split("\n");
    if (lines.some(isKbCheckLine)) return lines;
    const i = firstSpokenLineIndex(lines);
    return i < 0 ? lines : lines.map((l, j) => (j === i ? `[ ] ${l.trim()}` : l));
  };
  return [...asItems(a), ...asItems(b)].filter((l) => l.trim()).join("\n");
}

/** Placeholder replaced by the agent's name. */
export const KB_NAME_TOKEN = "{tên}";

export const KB_SCRIPT_MAX_STEPS = 20;
export const KB_SCRIPT_MAX_LINES = 60;
export const KB_SCRIPT_MAX_LINE = 600;

/** Starting point only — the user edits it to match the company's exact wording. */
export function defaultKbCallScript(agentName = "Duy"): KbCallScript {
  return {
    agentName,
    steps: [
      {
        id: "greet",
        title: "Chào & tìm hiểu nhu cầu",
        required: true,
        lines: [
          `[ ] VIB xin chào, em là ${KB_NAME_TOKEN}, em có thể hỗ trợ gì cho anh/chị ạ?`,
          "[ ] Xin tên KH để xưng hô",
          "[ ] Tóm tắt & xác nhận lại nhu cầu",
          "Dạ, anh/chị cho em xin tên để tiện xưng hô ạ?",
          "> Gọi tên KH đủ 3 lần/cuộc gọi: đầu call, trong lúc hỗ trợ, cuối call",
          "Anh/chị có thể chia sẻ rõ hơn tình huống anh/chị đang gặp được không ạ?",
          "Em xin phép tóm tắt lại yêu cầu của anh/chị gồm: (1)… (2)… Em hiểu như vậy đúng không ạ?",
        ],
      },
      {
        id: "verify",
        title: "Xác thực",
        required: true,
        lines: [
          "[ ] Xác thực KH theo quy định",
          "Để bảo mật thông tin, em xin phép xác nhận một vài thông tin của anh/chị ạ.",
          "Anh/chị vui lòng cho em xin họ tên đầy đủ ạ.",
          "Cảm ơn anh/chị đã cung cấp thông tin.",
        ],
      },
      {
        id: "hold",
        title: "Chờ máy / gọi lại",
        lines: [
          "Anh/chị vui lòng chờ máy giúp em trong giây lát để em kiểm tra thông tin ạ.",
          "Cảm ơn anh/chị đã chờ máy.",
          "Em xin phép ghi nhận và liên hệ lại anh/chị trong thời gian sớm nhất ạ.",
        ],
      },
      {
        id: "close",
        title: "Kết thúc",
        required: true,
        lines: [
          "[ ] Chốt lại nội dung đã hỗ trợ",
          "[ ] Hỏi KH cần hỗ trợ thêm gì không",
          "[ ] Chào & cảm ơn KH",
          "Em đã hỗ trợ anh/chị về … Anh/chị còn cần em hỗ trợ thông tin nào khác không ạ?",
          `Cảm ơn anh/chị đã liên hệ VIB. Chúc anh/chị một ngày tốt lành ạ.`,
        ],
      },
    ],
  };
}

export function fillAgentName(line: string, agentName: string): string {
  const name = agentName.trim();
  return name ? line.split(KB_NAME_TOKEN).join(name) : line;
}
