import { NextResponse } from "next/server";

/**
 * Usernames allowed to call OpenAI-backed APIs (comma-separated in env).
 *
 * If unset/empty, treat as "no allowlist" (allow any signed-in user).
 */
const OPENAI_ALLOWED_USERNAMES_RAW = process.env.OPENAI_ALLOWED_USERNAMES?.trim() ?? "";
const OPENAI_ALLOWED_USERNAMES =
  OPENAI_ALLOWED_USERNAMES_RAW.length > 0
    ? new Set(
        OPENAI_ALLOWED_USERNAMES_RAW
          .split(",")
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
      )
    : null;

export function userHasOpenAiAccess(
  username: string | null | undefined,
): boolean {
  if (!username?.trim()) return false;
  if (!OPENAI_ALLOWED_USERNAMES) return true;
  return OPENAI_ALLOWED_USERNAMES.has(username.trim().toLowerCase());
}

export function openAiAccessDeniedResponse() {
  return NextResponse.json(
    {
      error: "OpenAI features are limited to authorized accounts.",
      code: "openai_access_denied",
    },
    { status: 403 },
  );
}
