"use client";

import { getLastStoredUsername } from "@/lib/auth-context";
import { userHasOpenAiAccess } from "@/lib/openai-feature-access";

export function clientHasOpenAiAccess(): boolean {
  return userHasOpenAiAccess(getLastStoredUsername());
}
