import { z } from "zod";
import { buildListeningQuestionTutorContext } from "../lib/ielts-question-tutor-build";
import { bundledListeningExplanations } from "../lib/listening-bundled-evidence";
import { getPartContent } from "../lib/listening-part-content";

const contextSchema = z.object({
  skill: z.enum(["reading", "listening"]),
  setId: z.string().min(1),
  testId: z.string().min(1),
  questionNumber: z.number().int().min(1).max(40),
  part: z.number().int().min(1).max(4).optional(),
  testLabel: z.string().max(200).optional(),
  questionHint: z.string().max(4000).optional(),
  userAnswer: z.string().max(500).optional(),
  correctAnswer: z.string().max(500).optional(),
  passageOrTranscript: z.string().max(20_000).optional(),
  bundledEvidence: z.string().max(4000).optional(),
  options: z.string().max(4000).optional(),
});

const bodySchema = z.object({
  context: contextSchema,
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(8000),
      }),
    )
    .min(1)
    .max(24),
  locale: z.enum(["en", "vi"]).default("en"),
});

const exp = bundledListeningExplanations("cambridge-20", "test-1")[1];
const partContent = getPartContent("cambridge-20", "test-1");
const ctx = buildListeningQuestionTutorContext({
  setId: "cambridge-20",
  testId: "test-1",
  questionNumber: 1,
  userAnswer: "hotel",
  correctAnswer: "Fish",
  bundledEvidence: exp?.evidenceText?.trim() || exp?.passageExplanation?.trim(),
  testLabel: "Cambridge 20 Academic — Test 1",
  partContent,
});

console.log("questionHint:", ctx.questionHint);
console.log("context field lengths:");
for (const [k, v] of Object.entries(ctx)) {
  if (typeof v === "string") console.log(`  ${k}: ${v.length}`);
  else console.log(`  ${k}:`, v);
}

const r1 = contextSchema.safeParse(ctx);
if (!r1.success) {
  console.error("context fail", r1.error.flatten());
} else {
  console.log("context OK");
}

const body = {
  context: ctx,
  messages: [{ role: "user" as const, content: "Why was I wrong?" }],
  locale: "en" as const,
};
const r2 = bodySchema.safeParse(body);
if (!r2.success) {
  console.error("body fail", JSON.stringify(r2.error.flatten(), null, 2));
} else {
  console.log("body OK");
}
