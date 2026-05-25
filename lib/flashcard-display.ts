import type { PartOfSpeech } from "@/lib/types";
import { formatWordWithPosShort } from "@/lib/dictionary-pos";
import { getSelectedSense } from "@/lib/flashcard-sense-snapshot";
import type { FlashcardSenseSnapshot } from "@/lib/flashcard-sense-snapshot";

const POS_SHORT: Record<string, string> = {
  noun: "n.",
  verb: "v.",
  adjective: "adj.",
  adverb: "adv.",
  phrase: "phr.",
  other: "",
};

/** UI labels: first letter uppercase (Routine, Places, Problems). */
export function capitalizeDisplayLabel(text: string): string {
  const t = text.trim();
  if (!t) return t;
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Strip learner gloss suffixes like `Whereas(conj) = While` → `Whereas(conj)`. */
export function flashcardWordWithoutGloss(word: string): string {
  const w = word.trim();
  const eq = w.indexOf("=");
  if (eq >= 0) return w.slice(0, eq).trim();
  return w;
}

/** Word only for inside example sentences (no POS, no `= gloss`). */
export function flashcardSurfaceLemma(
  word: string,
  partOfSpeech?: string,
): string {
  return flashcardDrillLemma(word, partOfSpeech).lemma;
}

/** Label above drills: `whereas (conj.)` — not the full `word = definition` line. */
export function flashcardQuizWordLabel(
  word: string,
  partOfSpeech?: string,
): string {
  const raw = flashcardWordWithoutGloss(word);
  const { lemma, posLabel } = flashcardHeading(raw, partOfSpeech);
  return posLabel ? `${lemma} (${posLabel})` : lemma;
}

/** Keep highlight/selection spelling when dictionary returns the same lemma (e.g. achievements vs Achievements). */
export function preserveLemmaCasingFromSelection(
  selection: string,
  dictionaryLemma: string,
): string {
  const sel = flashcardHeading(flashcardWordWithoutGloss(selection)).lemma;
  const dict = dictionaryLemma.trim();
  if (!sel) return dict;
  if (!dict) return sel;
  if (sel.toLowerCase() === dict.toLowerCase()) return sel;
  return dict;
}

/** Remove IPA in slashes that was saved inside `word` (e.g. `decent /ˈdiː.sənt/`). */
export function stripInlineIpaFromHeadword(text: string): string {
  return text
    .replace(/\s*\/[^/\s][^/]*\/\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** `(adj. - /noʊn/)` → `adj.` so IPA is shown once via `resolveFlashcardIpa`. */
function posLabelFromParenInner(inner: string): string {
  let s = stripInlineIpaFromHeadword(inner);
  s = s.replace(/\s*-\s*$/g, "").trim();
  return s;
}

/** Display heading: `missing out (phr.)` */
export function flashcardHeading(
  word: string,
  partOfSpeech?: string,
): { lemma: string; posLabel: string } {
  const w = flashcardWordWithoutGloss(word);
  const paren = w.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (paren) {
    return {
      lemma: stripInlineIpaFromHeadword(paren[1]!.trim()),
      posLabel: posLabelFromParenInner(paren[2]!.trim()),
    };
  }
  const pos = (partOfSpeech ?? "").trim().toLowerCase();
  const short = POS_SHORT[pos] ?? (pos && pos !== "other" ? `${pos}.` : "");
  return { lemma: stripInlineIpaFromHeadword(w), posLabel: short };
}

const DRILL_GLOSS_TAIL =
  /\s+(?:between|meaning|refers?\s+to|is\s+when|is\s+defined|=\s|:)\s+.+/i;

/**
 * Practice / API lemma only — strips IPA, inline (pos/ipa) blocks, and trailing gloss
 * like `ceasefire (/ˈsiːsfaɪər/ N) between A and B` → `ceasefire` + `n.` from column.
 */
export function flashcardDrillLemma(
  word: string,
  partOfSpeech?: string,
): { lemma: string; posLabel: string } {
  let w = flashcardWordWithoutGloss(word).trim();
  if (!w) return { lemma: "", posLabel: "" };

  w = (w.split("><")[0] ?? w).trim();
  w = w.replace(/\/[^/]+\//g, " ");
  while (/\([^)]*\)/.test(w)) {
    w = w.replace(/\s*\([^)]*\)/g, " ").trim();
  }
  w = w.replace(/[\p{Extended_Pictographic}]/gu, "").replace(/\s+/g, " ").trim();
  w = w.replace(DRILL_GLOSS_TAIL, "").trim();

  const parts = w.split(/\s+/).filter(Boolean);
  if (parts.length > 5) {
    w = parts.slice(0, 4).join(" ");
  }

  const pos = (partOfSpeech ?? "").trim().toLowerCase();
  const short = POS_SHORT[pos] ?? (pos && pos !== "other" ? `${pos}.` : "");
  return { lemma: w, posLabel: short };
}

/** Learner-facing IPA, wrapped in slashes when missing them. */
const VIETNAMESE_CHARS =
  /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐ]/;

/** Drop bilingual learner notes (`tiết lộ - reveal`, `word(pos) = gloss`). */
function stripBilingualGlossPrefix(label: string): string {
  let s = label.trim();
  const eq = s.indexOf("=");
  if (eq > 0 && eq < 96) {
    const right = s.slice(eq + 1).trim();
    if (right.length >= 8 && /[a-z]/i.test(right)) s = right;
  }
  const dash = s.match(/^(.+?)\s*[-–—]\s+(.+)$/);
  if (dash) {
    const left = dash[1]!.trim();
    const right = dash[2]!.trim();
    const rightEnglish = /^[("'a-z]/i.test(right) && /[a-z]{3}/i.test(right);
    const leftVietnamese = VIETNAMESE_CHARS.test(left);
    const leftNonLatin =
      !/[a-zA-Z]{4}/.test(left) && /[\u0080-\uFFFF]/.test(left);
    if (rightEnglish && (leftVietnamese || leftNonLatin)) return right;
  }
  return s;
}

function trimDanglingMcPunctuation(label: string): string {
  return label
    .replace(/[,;:]+$/g, "")
    .replace(/\s+$/g, "")
    .trim();
}

/** MC gloss lines: lowercase first letter for consistent option styling. */
function normalizeMcGlossCase(label: string): string {
  const t = label.trim();
  if (!t || !/^[A-Z]/.test(t)) return t;
  if (/^[A-Z]{2,}$/.test(t.split(/\s/)[0] ?? "")) return t;
  return t.charAt(0).toLowerCase() + t.slice(1);
}

/** MC option text: English gloss only, tidy punctuation and casing. */
export function sanitizeMcOptionLabel(label: string): string {
  let s = label
    .trim()
    .replace(/\s*\/[^/\s][^/]*\/\s*/g, " ")
    .replace(/\s*[''']\/[^/]+\/[''']?\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  s = stripBilingualGlossPrefix(s);
  s = trimDanglingMcPunctuation(s);
  s = normalizeMcGlossCase(s);
  return s.trim();
}

/** Drill / practice prompt lines (readable body, not bold UI chrome). */
export const FLASHCARD_DRILL_PROMPT_CLASS =
  "text-[15px] font-normal leading-[1.65] text-zinc-800 dark:text-zinc-200";

/** Built sentence / example lines in drills. */
export const FLASHCARD_DRILL_BODY_CLASS =
  "text-[15px] font-normal leading-[1.65] text-zinc-800 dark:text-zinc-100";

/** IPA from `card.ipa`, else selected sense in `sense_snapshot`. */
export function resolveFlashcardIpa(card: {
  ipa?: string | null;
  senseSnapshot?: FlashcardSenseSnapshot | null;
}): string | undefined {
  const direct = (card.ipa ?? "").trim();
  if (direct && !/^n\/?a$/i.test(direct)) return direct;
  const sense = getSelectedSense(card.senseSnapshot ?? undefined);
  const fromSense = sense?.ipaUs?.trim();
  return fromSense || undefined;
}

export function formatFlashcardIpa(ipa?: string | null): string {
  const s = (ipa ?? "").trim();
  if (!s || /^n\/?a$/i.test(s)) return "";
  const inner = s.replace(/^\/+|\/+$/g, "");
  if (!inner) return "";
  return `/${inner}/`;
}

/** Inside parentheses: `adj. - /noʊn/` or pos-only / ipa-only. */
export function flashcardHeadingParenthetical(
  posLabel: string,
  ipa?: string | null,
): string {
  const pos = posLabel.trim();
  const ipaLabel = formatFlashcardIpa(ipa);
  if (pos && ipaLabel) return `${pos} - ${ipaLabel}`;
  if (pos) return pos;
  if (ipaLabel) return ipaLabel;
  return "";
}

/** Display heading: `known (adj. - /noʊn/)` */
export function flashcardHeadingLine(
  word: string,
  partOfSpeech?: string,
  ipa?: string | null,
): string {
  const { lemma, posLabel } = flashcardHeading(word, partOfSpeech);
  const inner = flashcardHeadingParenthetical(posLabel, ipa);
  return inner ? `${lemma} (${inner})` : lemma;
}

/** Parse one-line headword input back into word (+ pos in parens), IPA, and optional POS code. */
export function parseFlashcardHeadingLine(line: string): {
  word: string;
  ipa: string;
  posCode: PartOfSpeech | null;
} {
  const trimmed = flashcardWordWithoutGloss(line).trim();
  if (!trimmed) {
    return { word: "", ipa: "", posCode: null };
  }
  const match = trimmed.match(/^(.+?)\s*\(([^)]*)\)\s*$/);
  if (!match) {
    return { word: trimmed, ipa: "", posCode: null };
  }
  const lemma = match[1]!.trim();
  let inner = match[2]!.trim();
  let ipa = "";
  const slash = inner.match(/\/([^/]+)\//);
  if (slash) {
    ipa = formatFlashcardIpa(`/${slash[1]}/`);
    inner = inner.replace(/\/[^/]+\//g, "").trim();
  }
  inner = inner.replace(/\s*-\s*/g, " ").trim();
  const posCode = shortPosLabelToCode(inner);
  const word = posCode
    ? formatWordWithPosShort(lemma, posCode)
    : inner
      ? `${lemma} (${inner})`
      : lemma;
  return { word, ipa, posCode };
}

function shortPosLabelToCode(label: string): PartOfSpeech | null {
  const key = label.replace(/\.$/, "").trim().toLowerCase();
  if (!key) return null;
  const map: Record<string, PartOfSpeech> = {
    n: "n",
    noun: "n",
    v: "v",
    verb: "v",
    adj: "adj",
    adjective: "adj",
    adv: "adv",
    adverb: "adv",
    prep: "prep",
    preposition: "prep",
    pron: "pron",
    pronoun: "pron",
    conj: "conj",
    conjunction: "conj",
    det: "det",
    determiner: "det",
    interj: "interj",
    phr: "phrase",
    phrase: "phrase",
  };
  return map[key] ?? null;
}
