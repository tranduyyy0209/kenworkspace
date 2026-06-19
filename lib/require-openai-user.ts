import { NextResponse } from "next/server";
import { getAuthUser, type AuthUser } from "@/lib/get-auth-user";
import {
  openAiAccessDeniedResponse,
  userHasOpenAiAccess,
} from "@/lib/openai-feature-access";

/** Require signed-in user on the OpenAI allowlist. */
export async function requireOpenAiUser(
  req: Request,
): Promise<AuthUser | NextResponse> {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json(
      { error: "Sign in required for OpenAI features.", code: "unauthorized" },
      { status: 401 },
    );
  }
  if (!userHasOpenAiAccess(user.username)) {
    return openAiAccessDeniedResponse();
  }
  return user;
}
