/** Bilingual flashcard meaning: `{lemma}: {Vietnamese} - {English}`. */

const VIETNAMESE_CHARS =
  /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐ]/;

export type ParsedBilingualMeaning = {
  lemma?: string;
  vietnamese?: string;
  english: string;
};

function splitViEnDash(text: string): {
  vietnamese?: string;
  english: string;
} {
  const trimmed = text.trim();
  if (!trimmed) return { english: "" };

  const dash = trimmed.match(/^(.+?)\s*[-–—]\s+(.+)$/);
  if (dash) {
    const left = dash[1]!.trim();
    const right = dash[2]!.trim();
    const rightEnglish = /[a-zA-Z]{3}/.test(right);
    const leftVietnamese = VIETNAMESE_CHARS.test(left);
    if (rightEnglish && leftVietnamese) {
      return { vietnamese: left, english: right };
    }
  }

  const glued = trimmed.match(/^(.+?)[-–—]([A-Za-z].+)$/);
  if (glued) {
    const left = glued[1]!.trim();
    const right = glued[2]!.trim();
    if (VIETNAMESE_CHARS.test(left) && /[a-zA-Z]{3}/.test(right)) {
      return { vietnamese: left, english: right };
    }
  }
  return { english: trimmed };
}

export function parseFlashcardBilingualMeaning(
  raw: string,
): ParsedBilingualMeaning {
  const trimmed = raw.trim();
  if (!trimmed) return { english: "" };

  const colon = trimmed.match(/^([^:]{1,80}):\s*(.+)$/);
  if (colon) {
    const lemma = colon[1]!.trim();
    const rest = colon[2]!.trim();
    const split = splitViEnDash(rest);
    return { lemma, ...split };
  }

  return splitViEnDash(trimmed);
}

export function formatFlashcardBilingualMeaning(
  lemma: string,
  vietnamese: string,
  english: string,
): string {
  const head = lemma.trim();
  const vi = vietnamese.trim();
  const en = english.trim();
  if (!head) {
    if (vi && en) return `${vi} - ${en}`;
    return en || vi;
  }
  if (!vi) return en ? `${head}: ${en}` : head;
  if (!en) return `${head}: ${vi}`;
  return `${head}: ${vi} - ${en}`;
}

export function flashcardMeaningHasVietnamese(raw: string): boolean {
  return Boolean(parseFlashcardBilingualMeaning(raw).vietnamese?.trim());
}

export function flashcardMeaningNeedsLemmaPrefix(
  lemma: string,
  raw: string,
): boolean {
  const head = lemma.trim();
  if (!head) return false;
  const parsed = parseFlashcardBilingualMeaning(raw);
  if (!parsed.vietnamese?.trim() || !parsed.english.trim()) return false;
  return !parsed.lemma?.trim();
}

export function normalizeFlashcardBilingualMeaning(
  lemma: string,
  raw: string,
): string {
  const parsed = parseFlashcardBilingualMeaning(raw);
  if (!parsed.vietnamese?.trim()) return raw.trim();
  return formatFlashcardBilingualMeaning(
    parsed.lemma?.trim() || lemma.trim(),
    parsed.vietnamese,
    parsed.english,
  );
}

/** English gloss only — for MC options / drills that strip learner Vietnamese notes. */
export function flashcardEnglishMeaningOnly(raw: string): string {
  let s = raw.trim();
  const eq = s.indexOf("=");
  if (eq > 0 && eq < 96) {
    const right = s.slice(eq + 1).trim();
    if (right.length >= 8 && /[a-z]/i.test(right)) s = right;
  }
  const parsed = parseFlashcardBilingualMeaning(s);
  const candidate = parsed.english.trim() || s;
  const best = pickBestEnglishSegment(candidate);
  const noLemma = best.replace(/^[^:]{1,40}:\s*/, "");
  return (noLemma.trim() || best.trim()).replace(/\s+/g, " ").trim();
}

function pickBestEnglishSegment(text: string): string {
  const segments = text
    .split(/\s*[-–—=]\s*|(?<=[\u0100-\u1EF9])[-–—](?=[A-Za-z])/)
    .map((p) => p.trim())
    .filter(Boolean);
  const english = segments.filter(
    (p) => /[a-zA-Z]{2}/.test(p) && !VIETNAMESE_CHARS.test(p),
  );
  // No English part (e.g. a Vietnamese-only meaning): return nothing. Stripping the Vietnamese
  // letters instead left garbage like "dng n lc tinh thn" that then passed as an English option.
  if (english.length === 0) return "";
  return english.sort((a, b) => b.length - a.length)[0]!;
}
