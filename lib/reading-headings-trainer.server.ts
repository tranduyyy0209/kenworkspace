import "server-only";

import { getReadingContent } from "@/lib/reading-content";
import { getPracticeSectionsByType } from "@/lib/reading-practice-by-type";
import { answerKeyFor } from "@/lib/ielts-mistakes/answer-key.server";

/** One paragraph to give a heading to (the answer stays on the server). */
export type HeadingDrill = {
  id: string;
  label: string;
  title: string;
  letter: string;
  paragraph: string;
  headings: { letter: string; text: string }[];
};

type DrillWithAnswer = HeadingDrill & { answer: string };

/** "A. text…\n\nmore…\n\nB. text" → { A: "text…\n\nmore…", B: "text" } */
function splitLetteredParagraphs(content: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /(?:^|\n)\s*([A-J])[.)]\s+/g;
  const marks: { letter: string; start: number; bodyStart: number }[] = [];
  for (let m = re.exec(content); m; m = re.exec(content)) {
    marks.push({ letter: m[1]!, start: m.index, bodyStart: m.index + m[0].length });
  }
  marks.forEach((mk, i) => {
    const end = i + 1 < marks.length ? marks[i + 1]!.start : content.length;
    if (!out[mk.letter]) out[mk.letter] = content.slice(mk.bodyStart, end).trim();
  });
  return out;
}

let cache: DrillWithAnswer[] | null = null;

function allDrills(): DrillWithAnswer[] {
  if (cache) return cache;
  const drills: DrillWithAnswer[] = [];
  const seen = new Set<string>();
  for (const s of getPracticeSectionsByType("matching_headings")) {
    const content = getReadingContent(s.setId, s.testId);
    const key = answerKeyFor("reading", s.setId, s.testId);
    const passage = content?.passages.find((p) => p.part === s.passage);
    if (!content || !key || !passage) continue;
    const paragraphs = splitLetteredParagraphs(passage.content);
    for (const block of content.parts[s.passage].blocks) {
      if (block.type !== "paragraphMatch" || !block.headings?.length) continue;
      for (const item of block.items) {
        const letter = item.text.match(/\b([A-J])\s*$/)?.[1];
        const answer = key[item.qNum];
        const paragraph = letter ? paragraphs[letter] : undefined;
        if (!letter || typeof answer !== "string" || !paragraph || paragraph.length < 120) continue;
        const id = `${s.setId}|${s.testId}|${item.qNum}`;
        if (seen.has(id)) continue;
        seen.add(id);
        const book = s.setId.match(/(\d+)$/)?.[1] ?? s.setId;
        const test = s.testId.match(/(\d+)$/)?.[1] ?? s.testId;
        drills.push({
          id,
          label: `Cam ${book} · Test ${test} · Q${item.qNum}`,
          title: passage.title,
          letter,
          paragraph,
          headings: block.headings,
          answer: answer.trim().toLowerCase(),
        });
      }
    }
  }
  cache = drills;
  return drills;
}

export function headingDrillIds(): string[] {
  return allDrills().map((d) => d.id);
}

/** A drill the user has not done (random), or any when all are done. */
export function pickHeadingDrill(done: Set<string>): { drill: HeadingDrill; total: number; left: number } | null {
  const all = allDrills();
  if (!all.length) return null;
  const fresh = all.filter((d) => !done.has(d.id));
  const pool = fresh.length ? fresh : all;
  const d = pool[Math.floor(Math.random() * pool.length)]!;
  const { answer: _answer, ...drill } = d;
  void _answer;
  return { drill, total: all.length, left: fresh.length };
}

export function headingDrillWithAnswer(id: string): DrillWithAnswer | null {
  return allDrills().find((d) => d.id === id) ?? null;
}
