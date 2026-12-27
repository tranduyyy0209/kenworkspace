import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthUser } from "@/lib/get-auth-user";
import { openAiAccessDeniedResponse, userHasOpenAiAccess } from "@/lib/openai-feature-access";
import { supabaseForUserData } from "@/lib/supabase-server";
import { resolveVocabGateChallenge } from "@/lib/vocab-gate-challenge-server";
import { fillVocabGateDetails } from "@/lib/vocab-gate-details.server";

const bodySchema = z.object({
  cardId: z.string().max(200).optional(),
  wordKey: z.string().min(1).max(400),
});

/** POST {cardId?, wordKey} — the part of speech, IPA and example the word is missing. */
export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!userHasOpenAiAccess(user.username)) return openAiAccessDeniedResponse();
  if (!process.env.OPENAI_API_KEY) return NextResponse.json({ error: "Missing API key" }, { status: 503 });
  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  try {
    const db = supabaseForUserData();
    const word = await resolveVocabGateChallenge(db, user.id, undefined, body.data);
    if (!word) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(await fillVocabGateDetails(db, user.id, word));
  } catch (e) {
    console.error("vocab-gate details", e);
    return NextResponse.json({ error: "Failed to load details" }, { status: 500 });
  }
}
