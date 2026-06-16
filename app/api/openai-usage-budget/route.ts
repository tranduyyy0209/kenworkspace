import { NextResponse } from "next/server";
import { getOpenAiBudgetStatus } from "@/lib/openai-usage-budget";

export async function GET() {
  const status = await getOpenAiBudgetStatus();
  return NextResponse.json(status);
}
