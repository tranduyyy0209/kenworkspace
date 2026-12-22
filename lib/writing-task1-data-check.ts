import { z } from "zod";

export const task1DataCheckResultSchema = z.object({
  items: z
    .array(
      z.object({
        quote: z.string().max(400),
        verdict: z.enum(["ok", "wrong", "unclear"]),
        fix: z.string().max(400).optional().default(""),
        note: z.string().max(600).optional().default(""),
      }),
    )
    .max(40),
  missing: z.array(z.string().max(300)).max(5).optional().default([]),
});

export type Task1DataCheckResult = z.infer<typeof task1DataCheckResultSchema> & { usedImage?: boolean };
