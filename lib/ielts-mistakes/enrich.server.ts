import "server-only";

import { createOpenAI } from "@/lib/openai-client";
import type { CardQuestionContext } from "@/lib/ielts-mistakes/question-types";
import { PARAPHRASE_PATTERNS, type ParaphrasePattern } from "@/lib/ielts-mistakes/types";

/** Vietnamese letters: a card with one is vocabulary (word ↔ meaning), not a paraphrase. */
export const VIETNAMESE = /[ăâđêôơưàáảãạèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵ]/i;

export function isVocabularyCard(front: string, back: string): boolean {
  return VIETNAMESE.test(front) || VIETNAMESE.test(back);
}

type EnrichItem = {
  id: string;
  front: string;
  back: string;
  ctx: CardQuestionContext | null;
};

type Enrichment = {
  pattern: ParaphrasePattern;
  tip: string;
  distractors: string[];
};

const SYSTEM = `You help an IELTS learner (band 5.5 → 6.5) practise PARAPHRASE RECOGNITION.
Each card pairs QUESTION wording (front: what the test question says) with PASSAGE / TRANSCRIPT wording (back: how the text says the same idea).

For every card return:
- "pattern": exactly one of
  "synonym"      — different words, same meaning ("approval" ↔ "permission"),
  "negation"     — said through its opposite or a negative ("almost fully booked" ↔ "don't have any tables free"),
  "example"      — a category ↔ examples of it ("animals" ↔ "deer, squirrels"),
  "number"       — a number, amount or time said another way ("half" ↔ "50 percent"),
  "explanation"  — a short idea ↔ a longer description of it ("an increased workload" ↔ "managers may have to cover some duties"),
  "word-form"    — same root, different form ("decision" ↔ "decide").
- "tip": ONE short sentence in Vietnamese (max ~22 words) naming the ACTUAL words of this pair and what links them, e.g. "«no tables free» = «fully booked»: nhà hàng hết chỗ được nói bằng phủ định". Never generic advice like "chú ý từ đồng nghĩa".
- "distractors": THREE wrong answers, same style and length as the FRONT (question wording). They must be HARD — what a band-5.5 learner could pick:
  · NOT simple opposites (at most ONE of the three may be an opposite);
  · same topic as the back, but a different or only partly matching idea (too general, too specific, a related but different action);
  · or reuse a word that appears in the back / passage sentence but with another meaning (the classic IELTS word-match trap).
  None may mean the same as the back. None may repeat the front.
  When the card has a "gap_sentence", the learner sees that sentence and picks what goes in […]. Then each distractor MUST:
  · have the same grammatical form as the front (noun phrase for noun phrase, same verb form, same ending preposition), so the sentence reads as correct English with it in the gap;
  · make a believable sentence on the topic that is clearly FALSE according to passage_sentence;
  · never be a synonym or near-synonym of the front ("stored for" is NOT allowed when the front is "kept for").
  Check each one by putting it into the gap before you answer.

Return JSON: {"items":[{"id":"…","pattern":"…","tip":"…","distractors":["…","…","…"]}]}`;

const CHUNK = 12;

/** Tags cards with a pattern, a tip and three distractors (gpt-4.1: mini's often don't fit the gap; chunks in parallel). */
export async function enrichCards(apiKey: string, items: EnrichItem[]): Promise<Map<string, Enrichment>> {
  const openai = createOpenAI({ apiKey });
  const model = process.env.IELTS_CARD_ENRICH_MODEL?.trim() || "gpt-4.1";
  const out = new Map<string, Enrichment>();
  const chunks: EnrichItem[][] = [];
  for (let i = 0; i < items.length; i += CHUNK) chunks.push(items.slice(i, i + CHUNK));

  await Promise.all(
    chunks.map(async (chunk) => {
      const payload = chunk.map((c) => ({
        id: c.id,
        front: c.front,
        back: c.back,
        question: c.ctx?.questionText || undefined,
        passage_sentence: c.ctx?.evidence || undefined,
        gap_sentence: c.ctx?.quiz?.gap ? c.ctx.quiz.lead : undefined,
      }));
      try {
        const res = await openai.chat.completions.create({
          model,
          temperature: 0.4,
          response_format: { type: "json_object" },
          max_tokens: 2500,
          messages: [
            { role: "system", content: SYSTEM },
            { role: "user", content: JSON.stringify({ cards: payload }) },
          ],
        });
        const raw = res.choices[0]?.message?.content ?? "{}";
        const parsed = JSON.parse(raw) as { items?: unknown };
        if (!Array.isArray(parsed.items)) return;
        for (const it of parsed.items as Record<string, unknown>[]) {
          const id = typeof it.id === "string" ? it.id : "";
          const card = chunk.find((c) => c.id === id);
          if (!card) continue;
          const pattern = (PARAPHRASE_PATTERNS as readonly string[]).includes(String(it.pattern))
            ? (it.pattern as ParaphrasePattern)
            : "synonym";
          const front = card.front.trim().toLowerCase();
          const distractors = (Array.isArray(it.distractors) ? it.distractors : [])
            .filter((d): d is string => typeof d === "string")
            .map((d) => d.trim())
            .filter((d, i, all) => d && d.toLowerCase() !== front && all.indexOf(d) === i)
            .slice(0, 3);
          if (distractors.length < 3) continue;
          out.set(id, {
            pattern,
            tip: typeof it.tip === "string" ? it.tip.trim().slice(0, 240) : "",
            distractors,
          });
        }
      } catch (e) {
        console.warn("[ielts-mistakes] enrich chunk failed", e instanceof Error ? e.message : e);
      }
    }),
  );
  return out;
}
