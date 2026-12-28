import "server-only";

import { NextResponse } from "next/server";
import { ChatConflictError, chatErrorCode } from "@/lib/diary-chat/server";
import { hasClaude } from "@/lib/claude-client";
import { getAuthUser, type AuthUser } from "@/lib/get-auth-user";
import { openAiAccessDeniedResponse, userHasOpenAiAccess } from "@/lib/openai-feature-access";

const UUID = /^[0-9a-f-]{36}$/i;
export const isChatId = (id: string) => UUID.test(id);

/** The signed-in user, or the answer to send back. `ai`: the route calls OpenAI. */
export async function chatUser(req: Request, ai: boolean): Promise<AuthUser | NextResponse> {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (ai && !userHasOpenAiAccess(user.username)) return openAiAccessDeniedResponse();
  if (ai && !hasClaude() && !process.env.OPENAI_API_KEY) return NextResponse.json({ error: "ai" }, { status: 503 });
  return user;
}

export function chatFailure(where: string, e: unknown): NextResponse {
  if (e instanceof ChatConflictError) return NextResponse.json({ error: "conflict" }, { status: 409 });
  console.error(`diary chat: ${where}`, e);
  const code = chatErrorCode(e);
  return NextResponse.json({ error: code }, { status: code === "budget" ? 402 : 502 });
}
