import { tool } from "@openai/agents-realtime";

/** Realtime tool: AI marks current vocab word practiced → daily counter +1 (deduped in panel). */
export function createVocabMarkWordDoneTool(markDone: () => void) {
  return tool({
    name: "mark_word_done",
    description:
      "Mark the CURRENT vocabulary word as practiced for the learner's daily goal. Call ONCE per word when they understand the meaning AND have spoken at least one example sentence you responded to. Never call before their example. Never call twice for the same word.",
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
      return "Daily progress recorded for this word. Tell the learner briefly they did well and can tap Next word when ready for the next vocabulary card.";
    },
  });
}
