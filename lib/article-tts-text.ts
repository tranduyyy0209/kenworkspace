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

  const chunks: string[] = [];
  let remaining = trimmed;
  while (remaining.length > 0) {
    if (remaining.length <= maxLen) {
      chunks.push(remaining);
      break;
    }
    let cut = remaining.lastIndexOf("\n\n", maxLen);
    if (cut < maxLen * 0.45) cut = remaining.lastIndexOf(". ", maxLen);
    if (cut < maxLen * 0.25) cut = maxLen;
    chunks.push(remaining.slice(0, cut).trim());
    remaining = remaining.slice(cut).trim();
  }
  return chunks.filter(Boolean);
}

export function splitArticleSentences(text: string): string[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  const matches = normalized.match(/[^.!?]+[.!?]+|[^.!?]+$/g);
  return (matches ?? [normalized]).map((s) => s.trim()).filter(Boolean);
}

export type ArticleListenTimedSentence = {
  index: number;
  text: string;
  startTime: number;
  endTime: number;
};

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
