import { NextResponse } from "next/server";
import { createOpenAI } from "@/lib/openai-client";
import { readingTestsWithPassages } from "@/lib/reading-data";
import { engnovateReadingEvidence } from "@/lib/engnovate-reading-generated/evidence";
import { supabaseForUserData } from "@/lib/supabase-server";

export type VocabPair = {
  qNum: number;
  passage: string;   // exact phrase from passage sentence
  question: string;  // exact phrase from question statement
  vi: string;
  cefr: "B1" | "B2" | "C1";
  answer: "TRUE" | "FALSE" | "NOT GIVEN";
  part: number;
};

const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });

/**
 * Extract numbered question statements from passage content.
 * Scans the whole content; cross-referencing with evidence later filters to real questions.
 */
function parseQuestionStatements(content: string): Map<number, string> {
  const map = new Map<number, string>();
  const lines = content.split("\n");
  for (const line of lines) {
    const raw = line.trim();
    // Match "1 Text" or "1. Text" — number, optional dot, one or more spaces, non-empty text
    const m = raw.match(/^(\d+)\.?\s+(.+)$/);
    if (!m) continue;
    const num = parseInt(m[1], 10);
    const text = m[2].trim();
    // Skip answer-label-only lines and fill-in-blank lines
    if (text === "TRUE" || text === "FALSE" || text === "NOT GIVEN") continue;
    if (text.includes("…………………") || text.includes("________") || text.includes("……")) continue;
    // Skip very short tokens (likely not question statements)
    if (text.split(" ").length < 4) continue;
    if (!map.has(num)) map.set(num, text);
  }
  return map;
}

function buildPrompt(
  pairs: Array<{
    qNum: number;
    statement: string;
    evidence: string;
    answer: string;
    part: number;
  }>,
): string {
  const pairsText = pairs
    .map(
      (p) =>
        `Q${p.qNum} [Part ${p.part}, Answer: ${p.answer}]\n  QUESTION: "${p.statement}"\n  PASSAGE: "${p.evidence}"`,
    )
    .join("\n\n");

  return `You are an IELTS Reading expert. Below are real question-passage pairs from an IELTS exam.

For each pair:
- QUESTION is a statement from the exam
- PASSAGE is the exact sentence from the reading passage that is the evidence for the answer

Your task: identify the key phrase from the PASSAGE sentence and the key phrase from the QUESTION statement that express the same concept in different words (paraphrase). For FALSE answers, the phrases express CONTRADICTORY meanings — include them too as they're important to learn.

STRICT RULES:
- Use ONLY exact substrings from the provided QUESTION and PASSAGE texts — do NOT invent or rephrase
- Only include pairs where the vocabulary is at CEFR B2 level (IELTS 6–6.5): skip A1–B1 basics like "use", "big", "go", "forest" — focus on B2 words like "converted", "modification", "suppress"
- If no B2 phrase can be extracted from a pair, omit it
- Return at most 2–3 pairs total

Return ONLY valid JSON, no other text:
{"pairs": [{"qNum": 1, "passage": "exact phrase from PASSAGE", "question": "exact phrase from QUESTION", "vi": "Vietnamese meaning of the concept", "cefr": "B2", "answer": "TRUE"}]}

PAIRS:
${pairsText}`;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const setId = url.searchParams.get("setId");
  const testId = url.searchParams.get("testId");
  const partParam = url.searchParams.get("part");
  const refresh = url.searchParams.get("refresh") === "1";

  if (!setId || !testId) {
    return NextResponse.json({ error: "Missing setId or testId" }, { status: 400 });
  }

  const part = partParam ? parseInt(partParam, 10) : null;
  const cacheKey = `${setId}|${testId}`;
  const db = supabaseForUserData();

  if (!refresh) {
    const { data: cached } = await db
      .from("ielts_vocab_pairs")
      .select("pairs")
      .eq("set_id", setId)
      .eq("test_id", testId)
      .maybeSingle();

    if (cached) {
      const allPairs = cached.pairs as VocabPair[];
      return NextResponse.json({
        pairs: part ? allPairs.filter((p) => p.part === part) : allPairs,
        cached: true,
      });
    }
  }

  const test = readingTestsWithPassages[cacheKey];
  if (!test) {
    return NextResponse.json({ error: "Test content not found" }, { status: 404 });
  }

  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json({ error: "OpenAI not configured" }, { status: 503 });
  }

  const evidence = engnovateReadingEvidence[cacheKey] ?? {};

  // Build question-evidence pairs per passage
  const allPairs: VocabPair[] = [];

  for (const passage of test.passages) {
    const statements = parseQuestionStatements(passage.content);
    if (statements.size === 0) continue;

    const inputPairs: Array<{
      qNum: number;
      statement: string;
      evidence: string;
      answer: string;
      part: number;
    }> = [];

    for (const [qNum, statement] of statements.entries()) {
      const ev = evidence[qNum];
      if (!ev?.evidenceText) continue;
      // Only process TRUE/FALSE questions (these have clear paraphrase/contradiction relationships)
      const answer = ev.correctAnswer?.toUpperCase();
      if (answer !== "TRUE" && answer !== "FALSE") continue;
      inputPairs.push({
        qNum,
        statement,
        evidence: ev.evidenceText,
        answer,
        part: passage.part,
      });
    }

    if (inputPairs.length === 0) continue;

    try {
      const resp = await openai.chat.completions.create({
        model: process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
        temperature: 0.1,
        max_tokens: 800,
        response_format: { type: "json_object" },
        messages: [{ role: "user", content: buildPrompt(inputPairs) }],
      });

      const raw = resp.choices[0]?.message?.content?.trim() ?? "{}";
      const parsed = JSON.parse(raw) as { pairs?: Partial<VocabPair>[] };
      const pairs = Array.isArray(parsed.pairs) ? parsed.pairs : [];

      for (const p of pairs) {
        if (!p.passage || !p.question || !p.qNum) continue;
        allPairs.push({
          qNum: Number(p.qNum),
          passage: String(p.passage),
          question: String(p.question),
          vi: String(p.vi ?? ""),
          cefr: (p.cefr as VocabPair["cefr"]) ?? "B2",
          answer: (p.answer as VocabPair["answer"]) ?? "TRUE",
          part: passage.part,
        });
      }
    } catch (e) {
      console.error(`vocab-pairs passage ${passage.part}`, e);
    }
  }

  await db
    .from("ielts_vocab_pairs")
    .upsert({ set_id: setId, test_id: testId, pairs: allPairs }, { onConflict: "set_id,test_id" });

  return NextResponse.json({
    pairs: part ? allPairs.filter((p) => p.part === part) : allPairs,
    cached: false,
  });
}
