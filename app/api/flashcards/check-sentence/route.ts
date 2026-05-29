import { NextResponse } from "next/server";
import { z } from "zod";
import { checkFlashcardSentence } from "@/lib/flashcard-check-sentence-server";
import { getAuthUser } from "@/lib/get-auth-user";

const bodySchema = z.object({
  word: z.string().min(1).max(120),
  sentence: z.string().min(3).max(1200),
  definition: z.string().max(800).optional(),
});

export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json(
      { error: "Grammar check unavailable (missing API key)" },
      { status: 503 },
    );
  }

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  try {
    const result = await checkFlashcardSentence({
      word: body.word,
      sentence: body.sentence,
      definition: body.definition,
    });
    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof Error && e.message === "missing_openai_key") {
      return NextResponse.json(
        { error: "Grammar check unavailable (missing API key)" },
        { status: 503 },
      );
    }
    console.error("flashcards check-sentence", e);
    return NextResponse.json(
      { error: "Grammar check failed" },
      { status: 500 },
    );
  }
}
