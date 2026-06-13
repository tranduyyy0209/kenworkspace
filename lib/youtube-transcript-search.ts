import type { YoutubeTranscriptSegment } from "@/lib/youtube-transcript";

export type TranscriptMatch = {
  start: number;
  target: YoutubeTranscriptSegment;
  context: YoutubeTranscriptSegment[];
  index: number;
};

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
  const parts = phrase.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return false;
  if (parts.length === 1) return containsWord(text, parts[0]!);
  const pattern = parts.map((p) => escapeRegex(p)).join("\\s+");
  return new RegExp(`\\b${pattern}\\b`, "i").test(text);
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

/** Build fallback search terms — phrasal verbs like "advise to" → also try "advise". */
export function resolveVocabYoutubeSearchPlan(raw: string): VocabYoutubeSearchPlan {
  const display = raw.trim();
  const parts = display.split(/\s+/).filter(Boolean);
  const youtubeQueries: string[] = [];
  const transcriptQueries: string[] = [];

  const push = (q: string) => {
    const t = q.trim();
    if (!t || t.length < 2) return;
    if (!transcriptQueries.some((x) => x.toLowerCase() === t.toLowerCase())) {
      transcriptQueries.push(t);
    }
    const yt = `${t} english`;
    if (!youtubeQueries.includes(yt)) youtubeQueries.push(yt);
  };

  push(display);

  if (parts.length > 1) {
    const last = parts[parts.length - 1]!.toLowerCase();
    if (TRAILING_PARTICLES.has(last)) {
      push(parts.slice(0, -1).join(" "));
    }
    push(parts[0]!);
  }

  return { display, youtubeQueries, transcriptQueries };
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

function segmentMatchesQuery(
  segments: YoutubeTranscriptSegment[],
  index: number,
  query: string,
): boolean {
  const seg = segments[index]!;
  const q = query.trim();
  if (!q) return false;
  const parts = q.split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return containsWord(seg.text, q);
  if (containsPhrase(seg.text, q)) return true;
  return containsPhrase(segmentWindowText(segments, index, 1), q);
}

export function findTranscriptMatches(
  segments: YoutubeTranscriptSegment[],
  query: string,
  contextWindow = 2,
  maxMatches = 5,
): TranscriptMatch[] {
  const word = query.trim();
  if (!word || segments.length === 0) return [];

  const matches: TranscriptMatch[] = [];

  for (let index = 0; index < segments.length; index++) {
    const segment = segments[index]!;
    if (!segmentMatchesQuery(segments, index, word)) continue;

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
    const parts = phrase.trim().split(/\s+/).filter(Boolean);
    const pattern =
      parts.length > 1
        ? parts.map((p) => escapeRegex(p)).join("\\s+")
        : escapeRegex(phrase);
    const re = new RegExp(`(\\b${pattern}\\b)`, "i");
    const m = text.match(re);
    if (!m || m.index === undefined) return null;
    return {
      before: text.slice(0, m.index),
      match: m[1]!,
      after: text.slice(m.index + m[1]!.length),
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
