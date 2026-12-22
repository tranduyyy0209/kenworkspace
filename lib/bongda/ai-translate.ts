/**
 * Vietnamese football news → natural British English with OpenAI, written
 * the way a BBC Sport reporter would put it. Used only for the story the
 * user opens (titles in the list stay on the free Google translator).
 */
import OpenAI from "openai";
import { createOpenAI } from "@/lib/openai-client";

export const BONGDA_AI_MODEL = process.env.OPENAI_MODEL || "gpt-4.1-mini";

/** USD per 1M tokens (gpt-4.1-mini list price), for the daily budget. */
const PRICE_IN = 0.4;
const PRICE_OUT = 1.6;

export type AiTranslateStyle = "football" | "news";

const NEWS_SYSTEM = [
  "You translate Vietnamese news into English, written the way a BBC News journalist would write it.",
  "Keep every fact, name, number, date, place and the meaning of every quote. Do not add, drop or explain anything.",
  "Use natural, idiomatic English news style, not word-for-word translation.",
  "Keep Vietnamese place names in their usual English form (Hanoi, Ho Chi Minh City, Da Nang, Nghe An); keep people's names with their Vietnamese diacritics removed (Nguyen Van A).",
  "Translate Vietnamese institutions by their usual English names (Ministry of Education and Training, National Assembly, People's Committee).",
  "Input: a JSON object {\"segments\": [...]} of strings (headline, standfirst, paragraphs, photo captions).",
  "Output: a JSON object {\"segments\": [...]} with exactly the same number of strings in the same order, each the English version of the matching input. An empty string stays empty.",
].join(" ");

const SYSTEM = [
  "You translate Vietnamese football news into English, written the way a BBC Sport journalist would write it.",
  "Keep every fact, name, number, score and the meaning of every quote. Do not add, drop or explain anything.",
  "Use natural, idiomatic football English (e.g. 'doubled their lead', 'was sent off', 'will serve a one-match ban', 'pulled one back', 'kept a clean sheet'), not word-for-word translation.",
  "Use the usual English spelling of players, clubs and competitions (Premier League, not 'English Premier League' literal forms; 'Man Utd' only if the source uses the short form).",
  "'HLV X' is 'X' or 'manager X'/'head coach X' as natural; 'CĐV' are 'fans' or 'supporters'.",
  "Input: a JSON object {\"segments\": [...]} of strings (headline, standfirst, paragraphs, photo captions).",
  "Output: a JSON object {\"segments\": [...]} with exactly the same number of strings in the same order, each the English version of the matching input. An empty string stays empty.",
].join(" ");

export interface AiTranslation {
  segments: string[];
  usd: number;
}

/** Characters per request: small parts translated in parallel finish ~4x sooner. */
const CHUNK_CHARS = 1500;

export async function aiTranslateSegments(
  segments: string[],
  style: AiTranslateStyle = "football",
): Promise<AiTranslation> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) throw new Error("OPENAI_API_KEY is not set");
  const openai = createOpenAI({ apiKey });
  const chunks: string[][] = [];
  let cur: string[] = [];
  let size = 0;
  for (const s of segments) {
    if (cur.length > 0 && size + s.length > CHUNK_CHARS) {
      chunks.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(s);
    size += s.length;
  }
  if (cur.length) chunks.push(cur);
  const system = style === "news" ? NEWS_SYSTEM : SYSTEM;
  const parts = await Promise.all(chunks.map((c) => translateChunk(openai, c, system)));
  return { segments: parts.flatMap((p) => p.segments), usd: parts.reduce((n, p) => n + p.usd, 0) };
}

async function translateChunk(openai: OpenAI, segments: string[], system: string): Promise<AiTranslation> {
  const res = await openai.chat.completions.create({
    model: BONGDA_AI_MODEL,
    messages: [
      { role: "system", content: system },
      { role: "user", content: JSON.stringify({ segments }) },
    ],
    response_format: { type: "json_object" },
    temperature: 0.3,
    max_tokens: 3000,
  });
  const raw = res.choices[0]?.message?.content ?? "{}";
  const out = (JSON.parse(raw) as { segments?: unknown }).segments;
  if (!Array.isArray(out) || out.length !== segments.length || !out.every((s) => typeof s === "string")) {
    throw new Error("The translation came back in the wrong shape");
  }
  const usd =
    ((res.usage?.prompt_tokens ?? 0) * PRICE_IN + (res.usage?.completion_tokens ?? 0) * PRICE_OUT) / 1_000_000;
  return { segments: out as string[], usd };
}

/** Rough cost before the call (for the daily budget check). */
export function estimateAiTranslateUsd(segments: string[]): number {
  const chars = segments.reduce((n, s) => n + s.length, 0);
  const tokensIn = chars / 2.5 + 400;
  const tokensOut = chars / 3.5;
  return (tokensIn * PRICE_IN + tokensOut * PRICE_OUT) / 1_000_000;
}
