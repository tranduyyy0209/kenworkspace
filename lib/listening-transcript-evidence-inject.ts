import { fuzzyFindInNormText, normalizeAlignText } from "@/lib/listening-transcript-fuzzy";

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function decodeHtmlEntityAt(html: string, i: number): { char: string; len: number } | null {
  if (html[i] !== "&") return null;
  const semi = html.indexOf(";", i);
  if (semi < 0 || semi - i > 12) return null;
  const ent = html.slice(i, semi + 1);
  const map: Record<string, string> = {
    "&nbsp;": " ",
    "&amp;": "&",
    "&lt;": "<",
    "&gt;": ">",
    "&quot;": '"',
    "&pound;": "£",
  };
  const char = map[ent];
  if (!char) return null;
  return { char, len: ent.length };
}

/** Plain text of paragraph inner HTML (1 plain char per visible character). */
export function plainTextFromParagraphInner(innerHtml: string): string {
  let plain = "";
  for (let i = 0; i < innerHtml.length; ) {
    if (innerHtml[i] === "<") {
      const close = innerHtml.indexOf(">", i);
      if (close < 0) break;
      i = close + 1;
      continue;
    }
    const ent = decodeHtmlEntityAt(innerHtml, i);
    if (ent) {
      plain += ent.char;
      i += ent.len;
      continue;
    }
    plain += innerHtml[i]!;
    i++;
  }
  return plain;
}

/** Map plain-text offsets to offsets in paragraph inner HTML. */
export function htmlRangeForPlainRange(
  innerHtml: string,
  plainStart: number,
  plainEnd: number,
): { htmlStart: number; htmlEnd: number } | null {
  if (plainEnd <= plainStart) return null;
  let plainIdx = 0;
  let htmlStart = -1;
  let htmlEnd = -1;

  for (let i = 0; i < innerHtml.length; ) {
    if (innerHtml[i] === "<") {
      const close = innerHtml.indexOf(">", i);
      if (close < 0) break;
      i = close + 1;
      continue;
    }
    const ent = decodeHtmlEntityAt(innerHtml, i);
    const step = ent ? ent.len : 1;
    if (plainIdx === plainStart && htmlStart < 0) htmlStart = i;
    if (plainIdx === plainEnd) {
      htmlEnd = i;
      break;
    }
    plainIdx++;
    i += step;
  }

  if (htmlStart < 0) return null;
  if (htmlEnd < 0) htmlEnd = innerHtml.length;
  if (htmlEnd <= htmlStart) return null;
  return { htmlStart, htmlEnd };
}

function findSingleEvidencePlainRange(
  plain: string,
  evidence: string,
): { start: number; end: number } | null {
  const trimmed = evidence.trim();
  if (trimmed.length < 6) return null;

  const words = normalizeAlignText(trimmed)
    .split(" ")
    .filter((w) => w.length > 1);
  if (words.length >= 2) {
    const head = words.slice(0, Math.min(8, words.length));
    const pattern = head.map(escapeRegex).join("[\\s,.!?;:\\-—–'\"]+");
    const re = new RegExp(pattern, "i");
    const m = plain.match(re);
    if (m?.index != null) {
      return { start: m.index, end: m.index + m[0].length };
    }
  }

  const normPlain = normalizeAlignText(plain);
  const normEv = normalizeAlignText(trimmed);
  const fuzzy = fuzzyFindInNormText(normPlain, normEv, 0, 0.58);
  if (fuzzy) {
    const first = words[0] ?? normEv.split(" ")[0];
    if (first && first.length >= 3) {
      const idx = plain.toLowerCase().indexOf(first.toLowerCase());
      if (idx >= 0) {
        return {
          start: idx,
          end: Math.min(plain.length, idx + Math.max(trimmed.length, first.length + 8)),
        };
      }
    }
  }

  const probe = trimmed.slice(0, Math.min(trimmed.length, 48));
  if (probe.length >= 10) {
    const idx = plain.toLowerCase().indexOf(probe.toLowerCase());
    if (idx >= 0) return { start: idx, end: idx + probe.length };
  }

  return null;
}

function evidenceMatchCandidates(evidence: string): string[] {
  const trimmed = evidence.trim();
  const out: string[] = [trimmed];
  for (const sentence of trimmed.split(/(?<=[.!?])\s+/)) {
    const s = sentence.trim();
    if (s.length >= 12) out.push(s);
  }
  const words = normalizeAlignText(trimmed).split(" ").filter(Boolean);
  for (let n = Math.min(10, words.length); n >= 4; n--) {
    out.push(words.slice(0, n).join(" "));
    out.push(words.slice(-n).join(" "));
  }
  return [...new Set(out)].sort((a, b) => b.length - a.length);
}

export function findEvidencePlainRange(
  plain: string,
  evidence: string,
): { start: number; end: number } | null {
  for (const candidate of evidenceMatchCandidates(evidence)) {
    const found = findSingleEvidencePlainRange(plain, candidate);
    if (found) return found;
  }
  return null;
}

function wrapPlainRangeWithMark(
  innerHtml: string,
  qNum: number,
  plainStart: number,
  plainEnd: number,
): string | null {
  const range = htmlRangeForPlainRange(innerHtml, plainStart, plainEnd);
  if (!range) return null;
  const matched = innerHtml.slice(range.htmlStart, range.htmlEnd);
  if (!matched.trim()) return null;
  const mark = `<mark data-markjs="true" class="explanation-highlight">${matched}<span id="ielts-listening-explanation-number-${qNum}-0" class="ielts-listening-explanation-number">${qNum}</span></mark>`;
  return (
    innerHtml.slice(0, range.htmlStart) + mark + innerHtml.slice(range.htmlEnd)
  );
}

function injectMarksInParagraphInner(
  innerHtml: string,
  pending: Array<{ qNum: number; evidence: string }>,
): string {
  const plain = plainTextFromParagraphInner(innerHtml);
  const planned: Array<{ qNum: number; start: number; end: number }> = [];

  for (const { qNum, evidence } of pending) {
    if (innerHtml.includes(`ielts-listening-explanation-number-${qNum}-`)) continue;
    const found = findEvidencePlainRange(plain, evidence);
    if (found) planned.push({ qNum, ...found });
  }

  planned.sort((a, b) => b.start - a.start);
  let result = innerHtml;
  for (const row of planned) {
    const next = wrapPlainRangeWithMark(result, row.qNum, row.start, row.end);
    if (next) result = next;
  }
  return result;
}

/** Add answer `<mark>` badges from bundled evidence when Engnovate HTML has none (e.g. Cam 20 P2 monologue). */
export function injectListeningEvidenceMarks(
  html: string,
  part: number,
  resolveEvidence: (qNum: number) => string | undefined,
): string {
  const qStart = (part - 1) * 10 + 1;
  const qEnd = part * 10;
  const pending: Array<{ qNum: number; evidence: string }> = [];

  for (let qNum = qStart; qNum <= qEnd; qNum++) {
    if (html.includes(`ielts-listening-explanation-number-${qNum}-`)) continue;
    const evidence = resolveEvidence(qNum)?.trim() ?? "";
    if (evidence.length >= 6) pending.push({ qNum, evidence });
  }

  if (!pending.length) return html;

  return html.replace(
    /(<p\b[^>]*>)([\s\S]*?)(<\/p>)/gi,
    (_full, open: string, inner: string, close: string) => {
      const updated = injectMarksInParagraphInner(inner, pending);
      return open + updated + close;
    },
  );
}
