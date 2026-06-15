import type { YoutubeTranscriptSegment } from "@/lib/youtube-transcript";

export type TranscriptMatch = {
  start: number;
  target: YoutubeTranscriptSegment;
  context: YoutubeTranscriptSegment[];
  index: number;
};

/** Collapse hyphens and whitespace so "after-sale" matches "after sales". */
function normalizePhraseForMatch(text: string): string {
  return text.toLowerCase().replace(/-/g, " ").replace(/\s+/g, " ").trim();
}

/** sale ↔ sales and similar caption variants inside phrase tokens. */
function phraseTokenPattern(token: string): string {
  const t = escapeRegex(token.toLowerCase());
  if (t === "sale") return "(?:sale|sales)";
  if (t === "sales") return "(?:sales|sale)";
  return t;
}

/** Whole-word match — avoids `art` matching `part`, `article`, etc. */
export function containsWord(text: string, word: string): boolean {
  const trimmed = word.trim();
  if (!trimmed) return false;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b${escaped}\\b`, "i").test(text);
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Multi-word phrase with flexible whitespace between words. */
export function containsPhrase(text: string, phrase: string): boolean {
  const parts = normalizePhraseForMatch(phrase).split(" ").filter(Boolean);
  if (parts.length === 0) return false;
  const normText = normalizePhraseForMatch(text);
  if (parts.length === 1) {
    const re = new RegExp(`\\b${phraseTokenPattern(parts[0]!)}\\b`, "i");
    return re.test(normText);
  }
  const pattern = parts.map((p) => phraseTokenPattern(p)).join("\\s+");
  return new RegExp(`\\b${pattern}\\b`, "i").test(normText);
}

const TRAILING_PARTICLES = new Set([
  "to",
  "for",
  "of",
  "on",
  "with",
  "about",
  "from",
  "at",
  "in",
  "up",
  "out",
  "off",
  "into",
  "onto",
  "by",
  "as",
]);

export type VocabYoutubeSearchPlan = {
  display: string;
  youtubeQueries: string[];
  transcriptQueries: string[];
};

/** Light inflection fallbacks — captions rarely match exact flashcard surface form (absorbs vs absorb). */
export function expandVocabTranscriptVariants(word: string): string[] {
  const w = word.trim().toLowerCase();
  if (w.length < 3) return [];

  const out: string[] = [];
  const push = (v: string) => {
    const t = v.trim();
    if (t.length < 3 || t === w || out.includes(t)) return;
    out.push(t);
  };

  if (w.endsWith("ies") && w.length > 4) push(`${w.slice(0, -3)}y`);
  if (w.endsWith("es") && w.length > 4) {
    push(w.slice(0, -2));
    push(w.slice(0, -1));
  } else if (w.endsWith("s") && !w.endsWith("ss") && w.length > 3) {
    push(w.slice(0, -1));
  }
  if (w.endsWith("ed") && w.length > 4) {
    push(w.slice(0, -2));
    push(w.slice(0, -1));
  }
  if (w.endsWith("ing") && w.length > 5) push(w.slice(0, -3));

  if (w.endsWith("ature") && w.length > 6) {
    push(`${w.slice(0, -5)}ative`);
  }
  if (w.endsWith("tion") && w.length > 5) {
    push(`${w.slice(0, -4)}tional`);
    push(`${w.slice(0, -3)}`);
  }
  if (w.endsWith("ment") && w.length > 5) {
    push(`${w.slice(0, -4)}mental`);
  }

  if (w.length >= 4 && !w.endsWith("s")) push(`${w}s`);
  if (w.length >= 5 && !w.endsWith("ed")) push(`${w}ed`);
  if (w.length >= 5 && !w.endsWith("ing")) push(`${w}ing`);

  return out;
}

/** Hyphen / sale↔sales variants — captions say "after sales service" not "after-sale service". */
export function expandPhraseTranscriptVariants(phrase: string): string[] {
  const base = phrase.trim();
  if (!base) return [];

  const out: string[] = [];
  const push = (v: string) => {
    const t = v.trim();
    if (t.length < 2 || out.some((x) => x.toLowerCase() === t.toLowerCase())) return;
    out.push(t);
  };

  if (base.includes("-")) {
    const spaced = base.replace(/-/g, " ");
    push(spaced);
    push(spaced.replace(/\bsale\b/gi, "sales"));
    push(spaced.replace(/\bsales\b/gi, "sale"));
    const merged = base.replace(/-/g, "");
    if (merged.length >= 4 && merged !== base.replace(/\s+/g, "")) push(merged);
  }

  if (/\bsale\b/i.test(base)) push(base.replace(/\bsale\b/gi, "sales"));
  if (/\bsales\b/i.test(base)) push(base.replace(/\bsales\b/gi, "sale"));

  if (/\bafter[\s-]?sales?\b/i.test(base)) {
    push("after sales service");
    push("after-sales service");
  }

  return out;
}

/** Build fallback search terms — phrasal verbs like "advise to" → also try "advise". */
export function resolveVocabYoutubeSearchPlan(raw: string): VocabYoutubeSearchPlan {
  const display = raw.trim();
  const parts = display.split(/\s+/).filter(Boolean);
  const youtubeQueries: string[] = [];
  const transcriptQueries: string[] = [];

  const pushYoutube = (q: string) => {
    const t = q.trim();
    if (!t || t.length < 2) return;
    if (!youtubeQueries.some((x) => x.toLowerCase() === t.toLowerCase())) {
      youtubeQueries.push(t);
    }
  };

  const pushYoutubeVariants = (base: string) => {
    pushYoutube(base);
    pushYoutube(`${base} english`);
    if (base.split(/\s+/).length === 1) {
      pushYoutube(`${base} news`);
      pushYoutube(`define ${base}`);
      pushYoutube(`${base} meaning`);
    }
  };

  const push = (q: string) => {
    const t = q.trim();
    if (!t || t.length < 2) return;
    if (!transcriptQueries.some((x) => x.toLowerCase() === t.toLowerCase())) {
      transcriptQueries.push(t);
    }
    pushYoutubeVariants(t);
  };

  push(display);

  for (const variant of expandPhraseTranscriptVariants(display)) {
    push(variant);
  }

  for (const variant of expandVocabTranscriptVariants(display)) {
    push(variant);
  }

  if (/\bafter[\s-]?sales?\b/i.test(display)) {
    pushYoutube("after sales");
    pushYoutube("aftersales");
  }

  if (parts.length > 1) {
    const last = parts[parts.length - 1]!.toLowerCase();
    if (TRAILING_PARTICLES.has(last)) {
      push(parts.slice(0, -1).join(" "));
    }
    push(parts[0]!);
  }

  return {
    display,
    youtubeQueries: youtubeQueries.slice(0, 10),
    transcriptQueries,
  };
}

function segmentWindowText(
  segments: YoutubeTranscriptSegment[],
  index: number,
  radius = 1,
): string {
  const from = Math.max(0, index - radius);
  const to = Math.min(segments.length, index + radius + 1);
  return segments
    .slice(from, to)
    .map((s) => s.text)
    .join(" ");
}

function phraseSlideSize(query: string): number {
  const n = normalizePhraseForMatch(query).split(" ").filter(Boolean).length;
  if (n <= 1) return 1;
  return Math.min(n + 2, 8);
}

function findPhraseAnchorIndex(
  segments: YoutubeTranscriptSegment[],
  start: number,
  end: number,
  query: string,
): number {
  const parts = normalizePhraseForMatch(query).split(" ").filter(Boolean);
  if (parts.length === 0) return start;
  const first = parts[0]!;
  for (let i = start; i < end; i++) {
    const local = segments
      .slice(i, Math.min(end, i + 3))
      .map((s) => s.text)
      .join(" ");
    if (containsPhrase(local, query) || containsWord(segments[i]!.text, first)) {
      return i;
    }
  }
  return start;
}

export function findTranscriptMatches(
  segments: YoutubeTranscriptSegment[],
  query: string,
  contextWindow = 2,
  maxMatches = 5,
): TranscriptMatch[] {
  const word = query.trim();
  if (!word || segments.length === 0) return [];

  const parts = normalizePhraseForMatch(word).split(" ").filter(Boolean);
  const matches: TranscriptMatch[] = [];

  if (parts.length <= 1) {
    for (let index = 0; index < segments.length; index++) {
      const segment = segments[index]!;
      if (!containsWord(segment.text, word)) continue;

      const from = Math.max(0, index - contextWindow);
      const to = Math.min(segments.length, index + contextWindow + 1);

      matches.push({
        start: segment.start,
        target: segment,
        context: segments.slice(from, to),
        index,
      });

      if (matches.length >= maxMatches) break;
    }
    return matches;
  }

  const slide = phraseSlideSize(word);
  for (let index = 0; index < segments.length; index++) {
    const end = Math.min(segments.length, index + slide);
    const windowText = segments
      .slice(index, end)
      .map((s) => s.text)
      .join(" ");
    if (!containsPhrase(windowText, word)) continue;

    const targetIdx = findPhraseAnchorIndex(segments, index, end, word);
    const target = segments[targetIdx]!;
    const from = Math.max(0, targetIdx - contextWindow);
    const to = Math.min(segments.length, targetIdx + contextWindow + 1);

    matches.push({
      start: target.start,
      target,
      context: segments.slice(from, to),
      index: targetIdx,
    });

    if (matches.length >= maxMatches) break;
    index = end - 1;
  }

  return matches;
}

/** Try queries in order — first hit wins (phrase before headword). */
export function findTranscriptMatchesWithFallbacks(
  segments: YoutubeTranscriptSegment[],
  queries: string[],
  contextWindow = 2,
  maxMatches = 1,
): TranscriptMatch[] {
  for (const q of queries) {
    const hits = findTranscriptMatches(segments, q, contextWindow, maxMatches);
    if (hits.length > 0) return hits;
  }
  return [];
}

export function formatYoutubeTimestamp(sec: number): string {
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  if (h > 0) {
    return `${h}:${String(m % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

/** Highlight matched word in a sentence for display (returns HTML-safe segments). */
export function highlightWordInText(
  text: string,
  word: string,
): { before: string; match: string; after: string } | null {
  const trimmed = word.trim();
  if (!trimmed) return null;

  const tryPhrase = (phrase: string) => {
    const parts = normalizePhraseForMatch(phrase).split(" ").filter(Boolean);
    const pattern =
      parts.length > 1
        ? parts.map((p) => phraseTokenPattern(p)).join("\\s+")
        : phraseTokenPattern(parts[0] ?? phrase);
    const re = new RegExp(`(\\b${pattern}\\b)`, "i");
    const normText = normalizePhraseForMatch(text);
    const m = normText.match(re);
    if (!m || m.index === undefined) return null;
    // Map match index back to original text for display (approximate slice).
    const matchText = m[1]!;
    const origRe = new RegExp(
      matchText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      "i",
    );
    const origM = text.match(origRe);
    if (origM && origM.index !== undefined) {
      return {
        before: text.slice(0, origM.index),
        match: origM[0]!,
        after: text.slice(origM.index + origM[0]!.length),
      };
    }
    return {
      before: text.slice(0, m.index),
      match: matchText,
      after: text.slice(m.index + matchText.length),
    };
  };

  const direct = tryPhrase(trimmed);
  if (direct) return direct;

  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length > 1) {
    const last = parts[parts.length - 1]!.toLowerCase();
    if (TRAILING_PARTICLES.has(last)) {
      const head = parts.slice(0, -1).join(" ");
      const headHit = tryPhrase(head);
      if (headHit) return headHit;
    }
    const firstHit = tryPhrase(parts[0]!);
    if (firstHit) return firstHit;
  }

  return null;
}

function normalizeTranscriptChunk(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function capitalizeChunk(text: string): string {
  const t = normalizeTranscriptChunk(text);
  if (!t) return t;
  const head = t.charAt(0).toUpperCase() + t.slice(1);
  return /[.!?]$/.test(head) ? head : `${head}.`;
}

/** Turn raw caption lines into short readable paragraphs. */
export function formatTranscriptContextParagraphs(
  segments: string[],
  maxWordsPerParagraph = 14,
): string[] {
  const paragraphs: string[] = [];
  let buf = "";
  let wordCount = 0;

  const flush = () => {
    const next = capitalizeChunk(buf);
    if (next) paragraphs.push(next);
    buf = "";
    wordCount = 0;
  };

  for (const seg of segments) {
    const t = normalizeTranscriptChunk(seg);
    if (!t) continue;
    const wc = t.split(/\s+/).filter(Boolean).length;
    if (buf && wordCount + wc > maxWordsPerParagraph) flush();
    buf = buf ? `${buf} ${t}` : t;
    wordCount += wc;
    if (wordCount >= maxWordsPerParagraph) flush();
  }
  if (buf) flush();
  return paragraphs;
}

export function findTargetParagraphIndex(
  paragraphs: string[],
  target: string,
  word: string,
): number {
  const targetNorm = normalizeTranscriptChunk(target).toLowerCase();
  for (let i = 0; i < paragraphs.length; i++) {
    const p = paragraphs[i]!.toLowerCase();
    if (p.includes(targetNorm)) return i;
    if (containsWord(paragraphs[i]!, word)) return i;
  }
  return Math.max(0, Math.floor(paragraphs.length / 2));
}

export function youtubeWatchUrl(videoId: string, startSec: number): string {
  const base = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  if (startSec <= 0) return base;
  return `${base}&t=${Math.floor(startSec)}`;
}
