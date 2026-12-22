import "server-only";
import { createOpenAI } from "@/lib/openai-client";
import { z } from "zod";
import type { CardQuestionContext } from "@/lib/ielts-mistakes/question-types";

/** Cards per AI request. */
const BATCH = 12;

const replySchema = z.object({
  cards: z.array(
    z.object({
      id: z.string(),
      ok: z.boolean(),
      front: z.string().max(200).optional().default(""),
      back: z.string().max(200).optional().default(""),
      meaning: z.string().max(200).optional().default(""),
    }),
  ),
});

const SYSTEM = `You turn an IELTS learner's rough paraphrase notes into clean flashcards. Return only JSON: {"cards":[...]}.

For each item you get the test question, the correct answer (for multiple choice / matching: the letter AND the text of the correct option), the evidence sentence from the passage/transcript, and the learner's old note (front → back).
Find the paraphrase the learner missed: the words in the QUESTION or the CORRECT OPTION, and the words in the EVIDENCE that say the same thing in different words.

Return for each item {"id", "ok", "front", "back", "meaning"}:
- "front": 1–8 words copied EXACTLY from the question or the correct option text (same spelling, no "____", no option letter).
- "back": 1–10 words copied EXACTLY from the evidence that mean the same as "front".
- "meaning": the shared idea in short Vietnamese (max 8 words), e.g. "phủ lên trên".
- It must be the pair the learner's note is about (the note may be in Vietnamese or loose English). Keep it short: the key phrase, not the whole sentence.
- "front" and "back" must use DIFFERENT words; a name, a heading or the same words on both sides is not a paraphrase.
- "ok": false when the note's idea is not in these texts, when there is no real paraphrase (same words on both sides), or when the note is only a vocabulary word; then leave the other fields "".
Never invent text that is not in the question or evidence.`;

function norm(s: string): string {
  return s.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
}

export type RefineItem = { id: string; note: string; ctx: CardQuestionContext };

/**
 * Ask the AI for the question-wording → passage-wording pair of each card. Only pairs
 * copied from the test text are kept. failedIds: batches that errored (try again later).
 */
export async function refineCardPairs(
  apiKey: string,
  items: RefineItem[],
): Promise<{ updates: Map<string, { front: string; back: string; meaning: string }>; failedIds: Set<string> }> {
  const openai = createOpenAI({ apiKey });
  const model = process.env.IELTS_QUESTION_TUTOR_MODEL?.trim() || "gpt-4o";
  const batches: RefineItem[][] = [];
  for (let i = 0; i < items.length; i += BATCH) batches.push(items.slice(i, i + BATCH));

  const updates = new Map<string, { front: string; back: string; meaning: string }>();
  const failedIds = new Set<string>();
  await Promise.all(
    batches.map(async (batch) => {
      const payload = batch.map(({ id, note, ctx }) => ({
        id,
        question: ctx.questionText,
        evidence: ctx.evidence,
        answer: ctx.answer,
        note,
      }));
      try {
        const res = await openai.chat.completions.create({
          model,
          temperature: 0,
          max_tokens: 2000,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: SYSTEM },
            { role: "user", content: JSON.stringify({ items: payload }) },
          ],
        });
        const parsed = replySchema.safeParse(JSON.parse(res.choices[0]?.message?.content ?? "{}"));
        if (!parsed.success) throw new Error("bad AI reply");
        for (const r of parsed.data.cards) {
          const item = batch.find((c) => c.id === r.id);
          if (!item) continue;
          const front = r.front.replace(/_{2,}/g, "").trim();
          const back = r.back.trim();
          const questionSide = norm(`${item.ctx.questionText} ${item.ctx.answer}`);
          if (
            r.ok &&
            front &&
            back &&
            norm(front) !== norm(back) &&
            questionSide.includes(norm(front)) &&
            norm(item.ctx.evidence).includes(norm(back))
          ) {
            updates.set(item.id, { front, back, meaning: r.meaning.trim() });
          }
        }
      } catch (e) {
        console.error("[ielts-mistakes] refine batch", e);
        for (const c of batch) failedIds.add(c.id);
      }
    }),
  );
  return { updates, failedIds };
}
