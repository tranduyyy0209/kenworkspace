import { NextRequest, NextResponse } from "next/server";
import { drawCardPoolLine } from "@/lib/dolphin/card-pool-db";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

export const runtime = "nodejs";

/** POST — draw one random card from the pool (card stays in pool). */
export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!userHasPreplyFeatureAccess(user.username)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const result = await drawCardPoolLine();
    return NextResponse.json(result);
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Failed to draw";
    return NextResponse.json({ error: detail }, { status: 500 });
  }
}
