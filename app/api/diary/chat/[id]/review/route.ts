import { NextResponse } from "next/server";
import { chatFailure, chatUser, isChatId } from "@/lib/diary-chat/route";
import { reviewChat } from "@/lib/diary-chat/server";

/** POST /api/diary/chat/:id/review — the mistakes of this chat most worth fixing. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await chatUser(req, true);
  if (user instanceof NextResponse) return user;
  const { id } = await params;
  try {
    const chat = isChatId(id) ? await reviewChat(user.id, id) : null;
    return chat ? NextResponse.json({ chat }) : NextResponse.json({ error: "Not found" }, { status: 404 });
  } catch (e) {
    return chatFailure("review", e);
  }
}
