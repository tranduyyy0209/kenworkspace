import { createOpenAI } from "@/lib/openai-client";
import { z } from "zod";
import type { SentenceCheckStatus } from "@/lib/flashcard-sentence-feedback";

const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });
const MODEL = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";

const responseSchema = z.object({
  status: z.enum(["good", "minor", "wrong"]),
  spelling: z.string().max(200),
  grammar: z.string().max(280),
  headline: z.string().min(1).max(100),
  corrected: z.string().max(1200),
  tip: z.string().max(240),
});

function clampField(s: string, max: number): string {
  const t = s.trim();
  if (!t) return "";
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
}

function clampHeadline(s: string): string {
  return clampField(s, 100);
}

function clampTip(s: string): string {
  return clampField(s, 240);
}

export type FlashcardSentenceCheckResult = {
  status: SentenceCheckStatus;
  spelling: string;
  grammar: string;
  headline: string;
  corrected: string;
  tip: string;
  overallOk: boolean;
};

export async function checkFlashcardSentence(params: {
  word: string;
  sentence: string;
  definition?: string;
}): Promise<FlashcardSentenceCheckResult> {
  if (!process.env.OPENAI_API_KEY) {
    throw new Error("missing_openai_key");
  }

  const word = params.word.trim();
  const sentence = params.sentence.trim();
  const def = (params.definition ?? "").trim();

  const prompt = `Check this English learner sentence. You must evaluate spelling, grammar, and whether the target word is used correctly.

Target word/phrase: "${word}"
${def ? `Intended meaning: ${def.slice(0, 280)}` : ""}

Learner sentence:
"${sentence}"

Respond with ONLY valid JSON:
{
  "status": "good" | "minor" | "wrong",
  "spelling": "short note on spelling/punctuation/capitalization errors, or empty string",
  "grammar": "short note on grammar, word order, articles, prepositions, awkward phrasing, or empty string",
  "headline": "max 12 words — summary for the learner",
  "corrected": "the best natural B2 sentence(s) they should write",
  "tip": "max 30 words — vocabulary/collocation note about the target word, or empty string"
}

Evaluation order:
1) Spelling & punctuation: contractions (Im→I'm), typos, capitalization, missing apostrophes. Put findings in "spelling".
2) Grammar: subject-verb, tense, articles, prepositions, run-ons, phrasing that is actually wrong (e.g. "makes me too much eye strain" → explain in "grammar"). Put findings in "grammar". Correct-but-plain phrasing is not a grammar error.
3) Target word "${word}": natural collocation and correct sense? This drives "status".

status (be fair, not picky — this is a vocabulary exercise, not an exam):
- "good": the target word is used correctly and the sentence is understandable and grammatical. Capitalization, a missing full stop or comma, or a sentence that is correct but could sound more natural are still "good" (mention the nicer version in "corrected").
- "minor": the target word is used correctly, but there is a real grammar or spelling error (wrong tense, missing article, wrong preposition, misspelled word).
- "wrong": ONLY when the target word itself is misused: wrong meaning, wrong collocation that changes the meaning, wrong word form that breaks the sentence, or the word is missing.
- Style preferences are never errors. Do not lower the status because you would phrase it differently.
- If the learner sentence is already natural and matches what you would put in "corrected", status MUST be "good".

corrected (critical — must sound natural):
- Write what a fluent B2 speaker would actually say, not a clumsy minimal patch.
- Fix ALL spelling and grammar issues in the corrected sentence.
- Keep the learner's ideas and rough length; you may split run-ons or use a semicolon.
- Bad: only adding an apostrophe while leaving broken phrasing.
- Good: "I'm a freelancer who works online and spends most of my time on my computer, which often gives me a lot of eye strain."
- For "good" with no real issues: copy the learner sentence (fix only obvious typos).

tip:
- Empty when status is "good".
- Otherwise: one line about how "${word}" is typically used (collocations), not generic praise.

headline style: specific, e.g. "Spelling + eye strain phrasing" or "Natural usage". No "Good job".

Forbidden: encouragement fluff, multiple paragraphs in corrected, inventing new facts the learner did not imply.`;

  const resp = await openai.chat.completions.create({
    model: MODEL,
    messages: [
      {
        role: "system",
        content:
          "You are a concise English teacher. Output only valid JSON. Corrected sentences must be natural and idiomatic.",
      },
      { role: "user", content: prompt },
    ],
    temperature: 0.2,
    max_tokens: 450,
  });

  const raw = resp.choices[0]?.message?.content?.trim() ?? "{}";
  const json = raw.replace(/^```(?:json)?\n?/i, "").replace(/\n?```$/i, "");
  const parsed = responseSchema.parse(JSON.parse(json));

  const status = parsed.status as SentenceCheckStatus;
  const corrected =
    parsed.corrected.trim() || (status === "good" ? sentence : sentence);
  const tip = status === "good" ? "" : clampTip(parsed.tip);

  return {
    status,
    spelling: clampField(parsed.spelling, 200),
    grammar: clampField(parsed.grammar, 280),
    headline: clampHeadline(parsed.headline),
    corrected,
    tip,
    overallOk: status === "good",
  };
}
