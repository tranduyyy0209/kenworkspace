import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasOpenAiAccess } from "@/lib/openai-feature-access";
import { getOpenAiBudgetStatus } from "@/lib/openai-usage-budget";

export async function GET(req: Request) {
  const user = await getAuthUser(req);
  const status = await getOpenAiBudgetStatus();
  return NextResponse.json({
    ...status,
    hasAccess: userHasOpenAiAccess(user?.username),
  });
}
