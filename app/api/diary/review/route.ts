import { NextResponse } from "next/server";
import { z } from "zod";
import { chatFailure, chatUser } from "@/lib/diary-chat/route";
import { reviewPage } from "@/lib/diary-chat/server";
import { DIARY_PAGE_TEXT_MAX } from "@/lib/diary-chat/shared";

const bodySchema = z.object({ text: z.string().trim().min(1).max(DIARY_PAGE_TEXT_MAX) });

/** POST /api/diary/review { text } — the mistakes of a written page most worth fixing. */
export async function POST(req: Request) {
  const user = await chatUser(req, true);
  if (user instanceof NextResponse) return user;
  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  try {
    return NextResponse.json({ fixes: await reviewPage(body.data.text) });
  } catch (e) {
    return chatFailure("page review", e);
  }
}
