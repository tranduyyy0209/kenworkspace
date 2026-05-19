/** Split IELTS-style passage text on {{blankId}} markers. */
export function splitPassageWithBlanks(passage: string): Array<
  | { kind: "text"; text: string }
  | { kind: "blank"; blankId: string }
> {
  const parts = passage.split(/(\{\{\d+\}\})/g);
  const out: Array<
    | { kind: "text"; text: string }
    | { kind: "blank"; blankId: string }
  > = [];

  for (const part of parts) {
    if (!part) continue;
    const m = /^\{\{(\d+)\}\}$/.exec(part);
    if (m) {
      out.push({ kind: "blank", blankId: m[1]! });
    } else {
      out.push({ kind: "text", text: part });
    }
  }
  return out;
}

export function passageBlankIds(passage: string): string[] {
  const ids: string[] = [];
  const re = /\{\{(\d+)\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(passage)) !== null) {
    ids.push(m[1]!);
  }
  return ids;
}
