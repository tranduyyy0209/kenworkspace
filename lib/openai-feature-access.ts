import { NextResponse } from "next/server";

/** Usernames allowed to call OpenAI-backed APIs (comma-separated in env). */
const OPENAI_ALLOWED_USERNAMES = new Set(
  (process.env.OPENAI_ALLOWED_USERNAMES ?? "duykfc")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean),
);

export function userHasOpenAiAccess(
  username: string | null | undefined,
): boolean {
  if (!username?.trim()) return false;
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
