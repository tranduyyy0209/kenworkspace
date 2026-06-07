import { tool } from "@openai/agents-realtime";

/** Realtime tool: AI marks current vocab word practiced → daily counter +1 (deduped in panel). */
export function createVocabMarkWordDoneTool(markDone: () => void) {
  return tool({
    name: "mark_word_done",
    description:
      "Mark the CURRENT vocabulary word as practiced for the learner's daily goal. Call ONCE when the learner's own example sentence is acceptable (natural enough, correct meaning). Never call before they speak a sentence. Never call twice for the same word.",
    parameters: {
      type: "object",
      properties: {
        summary: {
          type: "string",
          description:
            "Very short note on what they did well (max 12 words, English)",
        },
      },
      required: ["summary"],
      additionalProperties: false,
    },
    strict: true,
    needsApproval: async () => false,
    execute: async () => {
      markDone();
      return "Done. Give one short encouraging line, then stop.";
    },
  });
}
