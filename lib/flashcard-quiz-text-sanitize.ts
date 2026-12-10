import { stripInlineIpaFromHeadword } from "@/lib/flashcard-display";

/** Decode common HTML entities in flashcard / quiz strings. */
export function decodeQuizHtmlEntities(raw: string): string {
  return raw
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'");
}

/** Remove IPA and phonetic brackets from learner-facing quiz text. */
export function stripQuizIpa(text: string): string {
  return text
    .replace(/\s*\/[^/\s][^/]*\/\s*/g, " ")
    .replace(/\s*\[[^\]\s][^\]]*\]\s*/g, " ")
    .replace(/\s*[''']\/[^/]+\/[''']?\s*/g, " ");
}

/** `genre s/ types/ kinds` → `genres`; `word / alt / alt2` → first word + s if plural hint. */
export function collapseSlashWordVariants(text: string): string {
  return text
    .replace(
      /\b([\p{L}]+)\s+s\/\s*(?:[\p{L}]+\s*\/\s*)+[\p{L}]+/giu,
      "$1s",
    )
    .replace(/\b([\p{L}]+)\s*\/\s*[\p{L}]+(?:\s*\/\s*[\p{L}]+)+/giu, "$1")
    .replace(/\s+\/\s+/g, " ");
}

/** Strip POS-only parens and empty metadata chunks. */
export function stripQuizPosMetadata(text: string): string {
  let s = text;
  s = s.replace(/\(\s*(?:n|v|adj|adv|phr|prep|conj|det|pron)\.\s*\)/gi, " ");
  s = s.replace(/\(\s*(?:noun|verb|adjective|adverb|phrase)\.?\s*\)/gi, " ");
  return s.replace(/\s+/g, " ").trim();
}

/** Full cleanup for context sentences and example lines in practice. */
export function sanitizeQuizDisplayText(raw: string): string {
  let s = decodeQuizHtmlEntities(raw);
  s = s.replace(/<[^>]+>/g, " ");
  s = stripQuizIpa(s);
  s = stripInlineIpaFromHeadword(s);
  s = collapseSlashWordVariants(s);
  s = stripQuizPosMetadata(s);
  return s.replace(/\s+/g, " ").trim();
}

/** Drop truncated relative clauses at the end of MC gloss lines. */
export function trimDanglingQuizFragment(text: string): string {
  let s = text.trim();
  s = s.replace(
    /\b(?:that|which|who|where|when|while|because|although|if)\s+(?:has|have|had|is|are|was|were|will|would|can|could|should|may|might)\s*$/i,
    "",
  );
  s = s.replace(/\b(?:that|which|who|where|when)\s*$/i, "");
  s = s.replace(/\b(?:a|an|the)\s+[\w-]+\s+(?:that|which)\s*$/i, "");
  // A gloss cut at a word limit can end on a joining word ("…like phones or", "…away from").
  let prev = "";
  while (prev !== s) {
    prev = s;
    s = s.replace(
      /[\s,]+(?:or|and|but|of|to|from|with|for|by|in|on|at|into|like|as|than|the|a|an|your|their|his|her|its|my|our|some|any)\s*$/i,
      "",
    );
  }
  return s.replace(/\s+/g, " ").trim();
}

export function quizTextHasIpa(text: string): boolean {
  return /\/[^/\s][^/]*\//.test(text) || /\[[^\]\s][^\]]*\]/.test(text);
}

/** Vietnamese letters (including đ/Đ) — practice MC must never show these. */
export const QUIZ_VIETNAMESE_CHARS =
  /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐ]/;

export function quizTextHasVietnamese(text: string): boolean {
  return QUIZ_VIETNAMESE_CHARS.test(text);
}

/** Keep only words written with the English alphabet (hard block on any Vietnamese). */
export function keepEnglishWordsOnly(text: string): string {
  return text
    .split(/\s+/)
    .map((w) => w.replace(/^[^a-zA-Z]+|[^a-zA-Z'-]+$/g, ""))
    .filter((w) => /^[a-zA-Z][a-zA-Z'-]*$/.test(w))
    .join(" ");
}

export function isEnglishOnlyQuizLabel(text: string): boolean {
  const s = text.trim();
  if (s.length < 6) return false;
  if (quizTextHasVietnamese(s)) return false;
  const words = s.split(/\s+/).filter(Boolean);
  if (words.length < 2) return false;
  return words.every((w) => {
    const core = w.replace(/^[^a-zA-Z]+|[^a-zA-Z'-]+$/g, "");
    return /^[a-zA-Z][a-zA-Z'-]*$/.test(core);
  });
}
