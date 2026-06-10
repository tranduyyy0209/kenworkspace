import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  clearNotesMailPool,
  getNotesMailPoolCount,
  normalizeNotesMailPoolLine,
} from "@/lib/dolphin/notes-mail-pool-db";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseForUserData } from "@/lib/supabase-server";

export const runtime = "nodejs";

const providerSchema = z.enum(["gmail", "hotmail"]);
const addSchema = z.object({
  provider: providerSchema,
  lines: z.array(z.string().trim().min(1)).min(1).max(500),
});
const queryProviderSchema = z.object({
  provider: providerSchema,
});

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const parsed = queryProviderSchema.safeParse({
    provider: searchParams.get("provider"),
  });
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid provider" }, { status: 400 });
  }

  try {
    const count = await getNotesMailPoolCount(
      user.id,
      parsed.data.provider,
    );
    return NextResponse.json({ count });
  } catch {
    return NextResponse.json({ error: "Failed to load pool" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const parsed = addSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const provider = parsed.data.provider;
  const uniq = new Set<string>();
  for (const raw of parsed.data.lines) {
    const line = normalizeNotesMailPoolLine(raw);
    if (!line) continue;
    uniq.add(line);
  }
  const lines = [...uniq];
  if (lines.length === 0) {
    return NextResponse.json({ added: 0 });
  }

  const db = supabaseForUserData();
  const { error } = await db.from("dolphin_notes_mail_pool").upsert(
    lines.map((line) => ({
      user_id: user.id,
      provider,
      line,
    })),
    { onConflict: "user_id,provider,line" },
  );
  if (error) {
    return NextResponse.json({ error: "Failed to save pool" }, { status: 500 });
  }

  const count = await getNotesMailPoolCount(user.id, provider, db);

  return NextResponse.json({ added: lines.length, count });
}

export async function DELETE(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const providerParam = searchParams.get("provider");
  const allProviders = providerParam === "all";

  if (!allProviders) {
    const parsed = queryProviderSchema.safeParse({ provider: providerParam });
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid provider" }, { status: 400 });
    }
    try {
      await clearNotesMailPool(user.id, parsed.data.provider);
      return NextResponse.json({ ok: true, count: 0 });
    } catch {
      return NextResponse.json({ error: "Failed to clear pool" }, { status: 500 });
    }
  }

  try {
    await clearNotesMailPool(user.id);
    return NextResponse.json({ ok: true, count: 0 });
  } catch {
    return NextResponse.json({ error: "Failed to clear pool" }, { status: 500 });
  }
}

