import { plainTextForSpeech } from "@/lib/english-speech";
import { OPENAI_TTS_ARTICLE_CHUNK_MAX } from "@/lib/openai-tts-config";
import { plainTextFromMaybeHtml } from "@/lib/vocab-gate-challenge";

/** Plain text for article TTS (title + body). */
export function buildArticleSpeechText(title: string, html: string): string {
  const titlePart = plainTextForSpeech(title);
  const body = plainTextFromMaybeHtml(html);
  if (!body) return titlePart;
  if (!titlePart) return body;
  return `${titlePart}. ${body}`;
}

/** Split long articles at paragraph / sentence boundaries for OpenAI TTS limits. */
export function chunkTextForTts(
  text: string,
  maxLen = OPENAI_TTS_ARTICLE_CHUNK_MAX,
): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxLen) return [trimmed];

  /** Smaller first chunk → faster time-to-first-play (~2–4s vs ~6–10s). */
  const FIRST_CHUNK_MAX = 420;

  const chunks: string[] = [];
  let remaining = trimmed;
  let isFirst = true;

  while (remaining.length > 0) {
    const limit = isFirst ? Math.min(FIRST_CHUNK_MAX, maxLen) : maxLen;
    isFirst = false;

    if (remaining.length <= limit) {
      chunks.push(remaining);
      break;
    }

    let cut = remaining.lastIndexOf("\n\n", limit);
    if (cut < limit * 0.45) cut = remaining.lastIndexOf(". ", limit);
    if (cut < limit * 0.25) cut = remaining.lastIndexOf(" ", limit);
    if (cut < 1) cut = limit;

    const piece = remaining.slice(0, cut).trim();
    if (piece) chunks.push(piece);
    remaining = remaining.slice(cut).trim();
  }

  return chunks.filter(Boolean);
}

export function splitArticleSentences(text: string): string[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  const raw = (normalized.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [normalized]).map((s) =>
    s.trim(),
  );

  // Merge fragments that are clearly not sentence starts:
  // - current fragment starts with a digit or lowercase (decimal split: "1." + "5 million")
  // - previous fragment is ≤4 chars (abbreviation: "U." + "S.", "Mr." + name)
  const merged: string[] = [];
  for (const part of raw) {
    if (!part) continue;
    const prev = merged[merged.length - 1];
    const isAbbrevContinuation =
      prev !== undefined &&
      (prev.length <= 4 || /^[0-9a-z]/.test(part));
    if (isAbbrevContinuation) {
      merged[merged.length - 1] = `${prev} ${part}`;
    } else {
      merged.push(part);
    }
  }

  return merged.filter(Boolean);
}

export type ArticleListenTimedSentence = {
  index: number;
  text: string;
  startTime: number;
  endTime: number;
};

/** Map each TTS chunk to global sentence indices for per-chunk highlight sync. */
export function mapTtsChunksToSentenceRanges(
  allSentences: string[],
  chunkTexts: string[],
): Array<{ start: number; end: number }> {
  if (!allSentences.length) return [];
  if (!chunkTexts.length) {
    return [{ start: 0, end: allSentences.length }];
  }

  const ranges: Array<{ start: number; end: number }> = [];
  let si = 0;

  for (const chunk of chunkTexts) {
    const start = si;
    const targetLen = chunk.replace(/\s+/g, " ").trim().length;
    let acc = "";
    while (si < allSentences.length) {
      acc = acc ? `${acc} ${allSentences[si]}` : allSentences[si]!;
      si += 1;
      if (targetLen <= 0 || acc.replace(/\s+/g, " ").trim().length >= targetLen * 0.92) {
        break;
      }
    }
    if (si === start && si < allSentences.length) {
      si += 1;
    }
    ranges.push({ start, end: si });
  }

  if (ranges.length && si < allSentences.length) {
    ranges[ranges.length - 1]!.end = allSentences.length;
  }
  return ranges;
}

/** Proportional sentence timeline from total audio duration (no word-level timestamps). */
export function buildArticleListenTimeline(
  sentences: string[],
  totalDurationSec: number,
): ArticleListenTimedSentence[] {
  if (!sentences.length || !Number.isFinite(totalDurationSec) || totalDurationSec <= 0) {
    return [];
  }
  const weights = sentences.map((s) => Math.max(s.length, 1));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  let t = 0;
  return sentences.map((text, i) => {
    const dur = (weights[i]! / totalWeight) * totalDurationSec;
    const startTime = t;
    t += dur;
    return { index: i, text, startTime, endTime: t };
  });
}
