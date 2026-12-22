/**
 * Turns the Mac's Whisper word timings (.cache/listening-words, from
 * transcribe.py) into two small generated files:
 *
 *   lib/listening-playback-generated/sentences.ts       each transcript sentence's
 *       [start, end], in the order splitTranscriptSentences gives (Dictation, Shadowing)
 *   lib/listening-playback-generated/evidence-clips.ts  per question, the window of
 *       the sentence(s) holding the answer (Mistake log cards and spelling clips)
 *
 *   npx tsx scripts/listening-words/build.ts
 *
 * Transcript words are lined up with Whisper's by longest common subsequence,
 * so words Whisper misheard or the transcript left out are simply skipped.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { engnovateTranscripts } from "../../lib/engnovate-listening-generated/transcripts";
import { engnovateListeningEvidence } from "../../lib/engnovate-listening-generated/evidence";
import { cambridge20Test3TranscriptHtml } from "../../lib/listening-transcript-cambridge-20-test-3";
import { splitTranscriptSentences, type SentenceTime } from "../../lib/listening-sentences";

type Word = [string, number, number];

const ROOT = process.cwd();
const WORDS_DIR = resolve(ROOT, ".cache/listening-words");
const OUT_DIR = resolve(ROOT, "lib/listening-playback-generated");

const NUM: Record<string, string> = {
  zero: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7",
  eight: "8", nine: "9", ten: "10", eleven: "11", twelve: "12", fifteen: "15", twenty: "20",
  thirty: "30", forty: "40", fifty: "50", hundred: "100",
};

function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/&[a-z]+;/g, " ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((t) => NUM[t] ?? t);
}

/** Longest common subsequence: for each a[i], the matched index in b, or -1. */
function lcsMatch(a: string[], b: string[]): Int32Array {
  const n = a.length;
  const m = b.length;
  const w = m + 1;
  const dp = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * w + j] =
        a[i] === b[j]
          ? dp[(i + 1) * w + j + 1] + 1
          : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
    }
  }
  const match = new Int32Array(n).fill(-1);
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      match[i] = j;
      i++;
      j++;
    } else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) i++;
    else j++;
  }
  return match;
}

const r2 = (x: number) => Math.round(x * 100) / 100;

type PartAlign = {
  sentences: { text: string; from: number; to: number }[]; // token range [from, to)
  times: SentenceTime[];
  tokenTime: (Word | null)[]; // whisper word for each transcript token
  flat: string[];
};

function alignPart(html: string, part: number, words: Word[]): PartAlign | null {
  const sents = splitTranscriptSentences(html, part);
  if (!sents.length || !words.length) return null;
  const flat: string[] = [];
  const sentences = sents.map((s) => {
    const from = flat.length;
    flat.push(...tokens(s.text));
    return { text: s.text, from, to: flat.length };
  });
  // Whisper "words" can hold two tokens ("self-drive"): each token keeps the word's time.
  const wt: string[] = [];
  const wref: Word[] = [];
  for (const w of words) for (const t of tokens(w[0])) {
    wt.push(t);
    wref.push(w);
  }
  const match = lcsMatch(flat, wt);
  const tokenTime = Array.from(match, (j) => (j >= 0 ? wref[j]! : null));

  const times: SentenceTime[] = sentences.map(({ from, to }) => {
    const len = to - from;
    let first = -1;
    let last = -1;
    let hits = 0;
    for (let k = from; k < to; k++) {
      if (!tokenTime[k]) continue;
      hits++;
      if (first < 0) first = k;
      last = k;
    }
    if (len === 0 || hits < Math.min(2, len) || hits / len < 0.4) return null;
    // Unmatched words at the edges: about 0.3 s each.
    const start = tokenTime[first]![1] - (first - from) * 0.3;
    const end = tokenTime[last]![2] + (to - 1 - last) * 0.3;
    if (end - start < 0.3 || end - start > 40) return null;
    return [r2(Math.max(0, start)), r2(end)];
  });
  // No overlaps: a sentence starts no earlier than the previous one ends (less a little).
  let prevEnd = 0;
  for (let i = 0; i < times.length; i++) {
    const t = times[i];
    if (!t) continue;
    if (t[0] < prevEnd - 0.15) t[0] = r2(prevEnd - 0.15);
    if (t[1] <= t[0] + 0.3) {
      times[i] = null;
      continue;
    }
    prevEnd = t[1];
  }
  return { sentences, times, tokenTime, flat };
}

/** Where the evidence's words sit in the part's transcript tokens: [from, to) or null. */
function findEvidence(flat: string[], ev: string[]): [number, number] | null {
  const head = ev.slice(0, 14);
  if (head.length < 3) return null;
  let bestAt = -1;
  let bestHits = 0;
  for (let i = 0; i < flat.length; i++) {
    let hits = 0;
    for (let k = 0; k < head.length && i + k < flat.length; k++) if (flat[i + k] === head[k]) hits++;
    if (hits > bestHits) {
      bestHits = hits;
      bestAt = i;
    }
  }
  if (bestAt < 0 || bestHits < Math.min(4, Math.ceil(head.length * 0.6))) return null;
  return [bestAt, Math.min(flat.length, bestAt + ev.length)];
}

function partOf(q: number, row: { partNumber?: number }): number {
  return row.partNumber ?? Math.min(4, Math.ceil(q / 10));
}

const sentenceOut: Record<string, SentenceTime[]> = {};
const clipOut: Record<string, Record<number, [number, number, string] | [number, number]>> = {};
let parts = 0;
let timed = 0;
let total = 0;
let clips = 0;
let questions = 0;

const files = existsSync(WORDS_DIR) ? readdirSync(WORDS_DIR).filter((f) => f.endsWith(".json")) : [];
const byKey = new Map<string, Word[]>();
for (const f of files) {
  const d = JSON.parse(readFileSync(resolve(WORDS_DIR, f), "utf8")) as { key: string; words: Word[] };
  byKey.set(d.key, d.words);
}

const aligned = new Map<string, PartAlign>();
for (const [key, words] of [...byKey].sort()) {
  const [setTest, partStr] = key.split("|");
  // Same source as /api/ielts-test-data's listening-transcript.
  const html =
    setTest === "cambridge-20:test-3"
      ? cambridge20Test3TranscriptHtml
      : (engnovateTranscripts as Record<string, string>)[setTest!];
  if (!html) continue;
  const a = alignPart(html, Number(partStr), words);
  if (!a) continue;
  parts++;
  total += a.times.length;
  timed += a.times.filter(Boolean).length;
  sentenceOut[key] = a.times;
  aligned.set(key, a);
}

for (const [testKey, rows] of Object.entries(engnovateListeningEvidence)) {
  const setTest = testKey.replace("|", ":");
  for (const [qStr, row] of Object.entries(rows)) {
    const q = Number(qStr);
    if (!row.evidence) continue;
    const a = aligned.get(`${setTest}|${partOf(q, row)}`);
    if (!a) continue;
    questions++;
    const ev = tokens(row.evidence);
    const span = findEvidence(a.flat, ev);
    if (!span) continue;
    // The sentences the evidence touches, by token range.
    const hit = a.sentences
      .map((s, i) => ({ ...s, i }))
      .filter((s) => s.to > span[0] && s.from < span[1]);
    const ts = hit.map((s) => a.times[s.i]).filter((t): t is [number, number] => !!t);
    let start: number | null = ts.length ? Math.min(...ts.map((t) => t[0])) : null;
    let end: number | null = ts.length ? Math.max(...ts.map((t) => t[1])) : null;
    if (start == null || end == null || end - start > 30) {
      // Fall back to the evidence words themselves.
      const tt = a.tokenTime.slice(span[0], span[1]).filter((w): w is Word => !!w);
      if (tt.length < 2) continue;
      start = tt[0]![1];
      end = tt[tt.length - 1]![2];
      if (end - start > 30 || end <= start) continue;
    }
    const text = hit.map((s) => s.text).join(" ");
    (clipOut[setTest] ??= {})[q] = text.length <= 400 ? [r2(start), r2(end), text] : [r2(start), r2(end)];
    clips++;
  }
}

writeFileSync(
  resolve(OUT_DIR, "sentences.ts"),
  `import type { SentenceTime } from "../listening-sentences";\n\n/** Generated by scripts/listening-words/build.ts from Whisper word timings — do not edit. */\nexport const listeningSentenceTimes: Record<string, SentenceTime[]> = ${JSON.stringify(sentenceOut)};\n`,
);
writeFileSync(
  resolve(OUT_DIR, "evidence-clips.ts"),
  `/**\n * Generated by scripts/listening-words/build.ts from Whisper word timings — do not edit.\n * Key "setId:testId" → question → [startSec, endSec, sentence?]: the sentence(s) holding the answer.\n */\nexport const listeningEvidenceClips: Record<string, Record<number, [number, number, string?]>> = ${JSON.stringify(clipOut)};\n`,
);
console.log(
  `parts ${parts}/${byKey.size}  sentences timed ${timed}/${total} (${((timed / Math.max(1, total)) * 100).toFixed(0)}%)  clips ${clips}/${questions}`,
);
