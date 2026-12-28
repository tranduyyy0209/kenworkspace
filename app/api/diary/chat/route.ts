import { NextResponse } from "next/server";
import { z } from "zod";
import { chatFailure, chatUser } from "@/lib/diary-chat/route";
import { listChats, startChat } from "@/lib/diary-chat/server";
import { DIARY_CHAT_TEXT_MAX, DIARY_CHAT_TOPIC_MAX } from "@/lib/diary-chat/shared";

/** GET /api/diary/chat — the user's chats, newest first. */
export async function GET(req: Request) {
  const user = await chatUser(req, false);
  if (user instanceof NextResponse) return user;
  try {
    return NextResponse.json({ chats: await listChats(user.id) });
  } catch (e) {
    return chatFailure("list", e);
  }
}

const startSchema = z.union([
  z.object({ topic: z.string().trim().min(2).max(DIARY_CHAT_TOPIC_MAX) }),
  z.object({ text: z.string().trim().min(1).max(DIARY_CHAT_TEXT_MAX) }),
]);

/** POST /api/diary/chat { topic } — a new chat, the AI writes first; or { text } — their own first message. */
export async function POST(req: Request) {
  const user = await chatUser(req, true);
  if (user instanceof NextResponse) return user;
  const body = startSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  try {
    const chat =
      "topic" in body.data
        ? await startChat(user.id, body.data.topic)
        : await startChat(user.id, body.data.text.slice(0, DIARY_CHAT_TOPIC_MAX), body.data.text);
    return NextResponse.json({ chat });
  } catch (e) {
    return chatFailure("start", e);
  }
}
