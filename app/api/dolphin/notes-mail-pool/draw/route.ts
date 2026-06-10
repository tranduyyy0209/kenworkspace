import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { drawNotesMailPoolLine } from "@/lib/dolphin/notes-mail-pool-db";
import { getAuthUser } from "@/lib/get-auth-user";

export const runtime = "nodejs";

const providerSchema = z.enum(["gmail", "hotmail"]);
const bodySchema = z.object({ provider: providerSchema });

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  try {
    const result = await drawNotesMailPoolLine(user.id, parsed.data.provider);
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: "Failed to draw" }, { status: 500 });
  }
}
