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
  // Local dev convenience: allow OpenAI features without sign-in if an API key is present.
  // Production remains locked to authenticated + (optional) allowlist users.
  if (
    process.env.NODE_ENV !== "production" &&
    process.env.OPENAI_API_KEY?.trim()
  ) {
    const devUsername = (process.env.OPENAI_DEV_USERNAME ?? "local").trim() || "local";
    return { id: "local-dev", username: devUsername };
  }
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
