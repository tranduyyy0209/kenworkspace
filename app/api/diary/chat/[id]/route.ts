import { NextResponse } from "next/server";
import { z } from "zod";
import { chatFailure, chatUser, isChatId } from "@/lib/diary-chat/route";
import { chatErrorCode, deleteChat, sendChatMessage } from "@/lib/diary-chat/server";
import { DIARY_CHAT_TEXT_MAX } from "@/lib/diary-chat/shared";

type Ctx = { params: Promise<{ id: string }> };
const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 });

const sendSchema = z.object({ text: z.string().trim().min(1).max(DIARY_CHAT_TEXT_MAX).optional() });

/**
 * POST /api/diary/chat/:id { text? } — send a message and get the reply.
 * When only the reply failed: 200 with `error`, and the message is saved. Without
 * `text`: ask for that missing reply again.
 */
export async function POST(req: Request, { params }: Ctx) {
  const user = await chatUser(req, true);
  if (user instanceof NextResponse) return user;
  const { id } = await params;
  if (!isChatId(id)) return notFound();
  const body = sendSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  try {
    const res = await sendChatMessage(user.id, id, body.data.text ?? null);
    if (!res) return notFound();
    if (!res.error) return NextResponse.json({ chat: res.chat });
    console.error("diary chat: reply", res.error);
    return NextResponse.json({ chat: res.chat, error: chatErrorCode(res.error) });
  } catch (e) {
    return chatFailure("send", e);
  }
}

/** DELETE /api/diary/chat/:id */
export async function DELETE(req: Request, { params }: Ctx) {
  const user = await chatUser(req, false);
  if (user instanceof NextResponse) return user;
  const { id } = await params;
  if (!isChatId(id)) return notFound();
  try {
    return (await deleteChat(user.id, id)) ? NextResponse.json({ ok: true }) : notFound();
  } catch (e) {
    return chatFailure("delete", e);
  }
}
