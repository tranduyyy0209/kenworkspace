import "server-only";
import { getReadingContent } from "@/lib/reading-content";
import { getPartContent } from "@/lib/listening-part-content";
import { getListeningSet, getListeningAudioUrls } from "@/lib/listening-data";
import {
  buildListeningQuestionTutorContext,
  buildReadingQuestionTutorContext,
} from "@/lib/ielts-question-tutor-build";
import { engnovateReadingEvidence } from "@/lib/engnovate-reading-generated/evidence";
import { engnovateListeningEvidence } from "@/lib/engnovate-listening-generated/evidence";
import { listeningEvidenceClips } from "@/lib/listening-playback-generated/evidence-clips";
import { listeningAnswerTimelines } from "@/lib/listening-playback-generated/answers";
import { listeningParagraphTimelines } from "@/lib/listening-playback-generated/paragraphs";
import { listeningAudioDurations } from "@/lib/listening-playback-generated/durations";
import { extractParagraphsFromTranscriptHtml } from "@/lib/listening-transcript-align";
import type { ListeningTranscriptAnswerTiming } from "@/lib/listening-transcript-timeline-types";
import { getDolListeningReviewForTest } from "@/lib/dol-listening-review";
import { getListeningTranscriptHtmlAsync } from "@/lib/listening-transcripts";
import { answerKeyFor } from "@/lib/ielts-mistakes/answer-key.server";
import { formatMistakeTest, type IeltsMistakeSkill } from "@/lib/ielts-mistakes/types";
import type { RedoQuestion } from "@/lib/ielts-mistakes/question-types";

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  pound: "£",
  euro: "€",
  eacute: "é",
  egrave: "è",
};

function decodeEntities(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === "#") {
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? m;
  });
}

function plain(html: string | undefined): string {
  const text = (html ?? "")
    // The transcript marks each answer with its question number: never show it.
    .replace(/<span[^>]*explanation-number[^>]*>[\s\S]*?<\/span>/gi, "")
    .replace(/<\/p>\s*<p[^>]*>/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  return decodeEntities(text)
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

type BlankPart = { type?: string; text?: string; qNum?: number; blank?: number };

function isBlankFor(el: unknown, q: number): boolean {
  if (!el || typeof el !== "object") return false;
  const p = el as BlankPart;
  return (p.type === "blank" && p.qNum === q) || p.blank === q;
}

function isAnyBlank(el: unknown): boolean {
  if (!el || typeof el !== "object") return false;
  const p = el as BlankPart;
  return p.type === "blank" || typeof p.blank === "number";
}

/**
 * Notes / table / flow-chart completion: the line that holds blank q, with the
 * blank shown as "____" (other blanks as "…") and its section title, e.g.
 * "The park: Wetland: lakes, ponds and a ____". Works for both content shapes
 * ({type:"blank", qNum} inside `parts`, and {blank: n} inside `content`).
 */
function blankLineFor(root: unknown, q: number): string | null {
  let found: string | null = null;
  const walk = (node: unknown, title: string): void => {
    if (found || !node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      if (node.some((el) => isBlankFor(el, q))) {
        const joined = node
          .map((el) => {
            if (isBlankFor(el, q)) return "____";
            if (isAnyBlank(el)) return "…";
            const t = (el as BlankPart)?.text;
            return typeof t === "string" ? t : "";
          })
          .join("");
        const line =
          joined
            .split(/\n+/)
            .map((l) => l.trim())
            .find((l) => l.includes("____")) ?? joined.trim();
        let clean = line.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
        // A long notes block on one line: keep the words around the blank only.
        const at = clean.indexOf("____");
        if (clean.length > 220 && at >= 0) {
          const from = Math.max(0, at - 140);
          const to = Math.min(clean.length, at + 4 + 90);
          clean = `${from > 0 ? "…" : ""}${clean.slice(from, to).trim()}${to < clean.length ? "…" : ""}`;
        }
        found = title && !clean.startsWith(title) ? `${title}: ${clean}` : clean;
        return;
      }
      for (const child of node) walk(child, title);
      return;
    }
    const obj = node as Record<string, unknown>;
    const nextTitle = typeof obj.title === "string" && obj.title.trim() ? obj.title.trim() : title;
    for (const value of Object.values(obj)) walk(value, nextTitle);
  };
  walk(root, "");
  return found;
}

/** "Question\nA. x\nB. y" with the same options listed separately → "Question". */
function withoutOptions(questionText: string, options: string): string {
  const firstOption = options.split("\n")[0]?.trim();
  if (!firstOption) return questionText;
  const i = questionText.indexOf(firstOption);
  return i > 0 ? questionText.slice(0, i).trim() : questionText;
}

/** Prefer the blank's own line (completion questions); else the tutor hint without
 *  a repeated option list. */
function questionTextFor(
  root: unknown,
  q: number,
  hint: string | undefined,
  options: string,
): string {
  const line = blankLineFor(root, q);
  if (line) return decodeEntities(line);
  return decodeEntities(withoutOptions(hint?.trim() ?? "", options));
}

type Clip = { startSec: number; endSec: number; approx: boolean; answerSentence?: string };

function plainWords(s: string): string[] {
  return decodeEntities(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter(Boolean);
}

/** Stored Whisper answer times are only trusted when they look sane: in question
 *  order and spread over the part (one bad run piled all ten into the last 9 s). */
function saneStoredAnswers(rows: ListeningTranscriptAnswerTiming[] | undefined): boolean {
  if (!rows || rows.length === 0) return false;
  const sorted = [...rows].sort((a, b) => a.qNum - b.qNum);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].startSec < sorted[i - 1].startSec - 1) return false;
  }
  if (sorted.length >= 3) {
    const span = sorted[sorted.length - 1].startSec - sorted[0].startSec;
    if (span < 20 * (sorted.length - 1) * 0.5) return false;
  }
  return true;
}

/**
 * Where in the part q's evidence is spoken. In order of trust:
 * 1. DOL's per-question clip; 2. stored Whisper word timings (when sane);
 * 3. an estimate: the evidence's position in the transcript text, mapped onto
 *    the speech part of the audio (wide window, flagged approx).
 */
function listeningClip(
  setId: string,
  testId: string,
  part: number,
  q: number,
  rawHtml: string | undefined,
  evidence: string,
  /** Tight: just the sentence (paraphrase cards, spelling), not 30 s of lead-in. */
  tight = false,
): Clip | null {
  const key = `${setId}:${testId}|${part}`;
  const duration = listeningAudioDurations[key];

  const dol = getDolListeningReviewForTest(setId, testId)?.[q]?.audioClip;
  if (dol && Number.isFinite(dol[0]) && Number.isFinite(dol[1]) && dol[1] > dol[0]) {
    return tight
      ? { startSec: Math.max(0, dol[0] - 2), endSec: dol[1] + 1.5, approx: false }
      : { startSec: Math.max(0, dol[0] - 20), endSec: dol[1] + 3, approx: false };
  }

  // The answer's sentence, timed from Whisper word timings (Mac, all parts).
  const ev = listeningEvidenceClips[`${setId}:${testId}`]?.[q];
  if (ev && ev[1] > ev[0]) {
    return {
      startSec: Math.max(0, ev[0] - (tight ? 0.4 : 20)),
      endSec: ev[1] + (tight ? 0.8 : 3),
      approx: false,
      answerSentence: ev[2],
    };
  }

  const stored = listeningAnswerTimelines[key];
  if (saneStoredAnswers(stored)) {
    const t = stored.find((row) => row.qNum === q);
    if (t && Number.isFinite(t.startSec) && Number.isFinite(t.endSec)) {
      // The answer word's own time is the anchor. Its sentence window is used only
      // when it really surrounds the word (some stored windows are broken).
      const sentenceOk =
        t.sentenceStartSec != null &&
        t.sentenceEndSec != null &&
        t.sentenceStartSec <= t.startSec &&
        t.startSec - t.sentenceStartSec < 25 &&
        t.sentenceEndSec >= t.endSec &&
        t.sentenceEndSec - t.endSec < 25;
      const from = sentenceOk ? t.sentenceStartSec! : t.startSec;
      const to = sentenceOk ? t.sentenceEndSec! : t.endSec + 3;
      return {
        startSec: Math.max(0, from - (tight ? 0.6 : 30)),
        endSec: to + (tight ? 1 : 4),
        approx: false,
        // Timeline sentences carry the question marker as " 1 ," — drop it.
        answerSentence: sentenceOk
          ? t.sentence?.replace(/\s+\d{1,2}\s+(?=[,.;:!?])/g, "").replace(/\s+/g, " ").trim() || undefined
          : undefined,
      };
    }
  }

  if (!rawHtml || !duration || evidence.trim().length < 8) return null;
  const paras = extractParagraphsFromTranscriptHtml(rawHtml).map((p) => plainWords(p.plainText));
  const total = paras.reduce((n, w) => n + w.length, 0);
  const evWords = plainWords(evidence).slice(0, 14);
  if (total === 0 || evWords.length < 3) return null;

  // Find where the evidence's opening words best line up with the transcript.
  const flat = paras.flat();
  let bestAt = -1;
  let bestHits = 0;
  for (let i = 0; i < flat.length; i++) {
    let hits = 0;
    for (let k = 0; k < evWords.length && i + k < flat.length; k++) {
      if (flat[i + k] === evWords[k]) hits++;
    }
    if (hits > bestHits) {
      bestHits = hits;
      bestAt = i;
    }
  }
  if (bestAt < 0 || bestHits < Math.min(4, Math.ceil(evWords.length * 0.5))) return null;

  // Speech starts after the examiner's intro; the first stored paragraph time is a fair guess.
  const firstPara = listeningParagraphTimelines[key]?.[0]?.startSec;
  const speechStart = firstPara != null && firstPara < 120 ? firstPara : 20;
  const at = speechStart + (bestAt / total) * Math.max(1, duration - speechStart);
  return tight
    ? { startSec: Math.max(0, at - 12), endSec: Math.min(duration, at + 15), approx: true }
    : { startSec: Math.max(0, at - 40), endSec: Math.min(duration, at + 30), approx: true };
}

/** Everything the redo screen needs for one question, from the bundled test data. */
export async function buildRedoQuestion(
  skill: IeltsMistakeSkill,
  setId: string,
  testId: string,
  q: number,
  /**
   * light: question + evidence only (no transcript, no audio clip), for card context.
   * tightClip: with light, still find the audio, cut to just the answer's sentence.
   */
  opts: { light?: boolean; tightClip?: boolean } = {},
): Promise<RedoQuestion | null> {
  const key = answerKeyFor(skill, setId, testId);
  const expected = key?.[q];
  if (expected == null || (Array.isArray(expected) ? expected.length === 0 : !String(expected).trim())) {
    return null;
  }
  const testLabel = formatMistakeTest(setId, testId);

  if (skill === "reading") {
    const content = getReadingContent(setId, testId);
    const ctx = buildReadingQuestionTutorContext({
      setId,
      testId,
      questionNumber: q,
      content,
      testLabel,
    });
    const part = ctx.part ?? 1;
    const passage = content?.passages?.find((p) => p.part === part);
    const options = decodeEntities(ctx.options ?? "");
    const ev = (engnovateReadingEvidence as Record<string, Record<number, { evidenceText?: string }>>)[
      `${setId}|${testId}`
    ]?.[q];
    return {
      skill,
      setId,
      testId,
      questionNumber: q,
      part,
      testLabel,
      instruction: decodeEntities(ctx.instruction ?? ""),
      questionText: questionTextFor(content?.parts?.[part as 1 | 2 | 3]?.blocks, q, ctx.questionHint, options),
      options,
      expected,
      evidence: decodeEntities(ev?.evidenceText?.trim() ?? ""),
      passageTitle: decodeEntities(passage?.title ?? ""),
      passage: decodeEntities(passage?.content?.trim() ?? ""),
      audio: null,
      openHref: `/reading/${setId}/${testId}?part=${part}`,
    };
  }

  if (skill === "listening") {
    const partContent = getPartContent(setId, testId);
    const ctx = buildListeningQuestionTutorContext({
      setId,
      testId,
      questionNumber: q,
      partContent,
      testLabel,
    });
    const part = ctx.part ?? 1;
    const set = getListeningSet(setId);
    const test = set?.tests.find((t) => t.id === testId);
    const urls = set && test ? getListeningAudioUrls(set, test, part) : [];
    const evidenceRows = engnovateListeningEvidence[`${setId}|${testId}`];
    const evidenceText = plain(evidenceRows?.[q]?.evidence);
    let transcriptHtml: string | undefined;
    if (!opts.light || !evidenceText || opts.tightClip) {
      try {
        transcriptHtml = await getListeningTranscriptHtmlAsync(setId, testId, part);
      } catch {
        transcriptHtml = undefined;
      }
    }
    const transcript = opts.light ? "" : plain(transcriptHtml);
    const clip = opts.light && evidenceText && !opts.tightClip
      ? null
      : listeningClip(setId, testId, part, q, transcriptHtml, evidenceText, Boolean(opts.tightClip));
    const options = decodeEntities(ctx.options ?? "");
    return {
      skill,
      setId,
      testId,
      questionNumber: q,
      part,
      testLabel,
      instruction: decodeEntities(ctx.instruction ?? ""),
      questionText: questionTextFor(
        partContent[`part${part}` as keyof typeof partContent],
        q,
        ctx.questionHint,
        options,
      ),
      options,
      expected,
      evidence: evidenceText || clip?.answerSentence || "",
      passageTitle: "",
      passage: transcript,
      audio: urls.length
        ? {
            urls,
            startSec: clip?.startSec ?? 0,
            endSec: clip?.endSec ?? null,
            approx: clip?.approx ?? false,
          }
        : null,
      openHref: `/listening/${setId}/${testId}?part=${part}`,
    };
  }

  return null;
}
