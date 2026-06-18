import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  addBankCards,
  clearCardPool,
  getCardPoolCount,
  listBankCards,
  listCardPoolLines,
  normalizeCardPoolLine,
  removeCardPoolLine,
  updateBankCard,
} from "@/lib/dolphin/card-pool-db";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

export const runtime = "nodejs";

const addSchema = z.object({
  lines: z.array(z.string().trim().min(1)).min(1).max(500).optional(),
  entries: z
    .array(
      z.object({
        line: z.string().trim().min(1),
        displayName: z.string().trim().optional(),
      }),
    )
    .min(1)
    .max(500)
    .optional(),
});

const patchSchema = z.object({
  line: z.string().trim().min(1),
  displayName: z.string().trim().optional(),
  isUsedBook1: z.boolean().optional(),
  isUsedBook2: z.boolean().optional(),
  usedProfileId: z.string().trim().max(64).nullable().optional(),
  usedProfileName: z.string().trim().max(256).nullable().optional(),
});

async function requirePreplyUser(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (!userHasPreplyFeatureAccess(user.username)) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { user };
}

/** GET — shared card pool count. */
export async function GET(req: NextRequest) {
  const auth = await requirePreplyUser(req);
  if (auth.error) return auth.error;

  try {
    const [count, lines] = await Promise.all([
      getCardPoolCount(),
      listCardPoolLines(),
    ]);
    let cards: Awaited<ReturnType<typeof listBankCards>> = [];
    try {
      cards = await listBankCards();
    } catch {
      cards = lines.map((line) => ({
        line,
        displayName: "",
        isUsedBook1: false,
        isUsedBook2: false,
        usedProfileId: "",
        usedProfileName: "",
        linkedProfiles: [],
        createdAt: "",
      }));
    }
    return NextResponse.json({ count, lines, cards });
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Failed to load pool";
    return NextResponse.json({ error: detail }, { status: 500 });
  }
}

/** POST — add lines to shared card pool. */
export async function POST(req: NextRequest) {
  const auth = await requirePreplyUser(req);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => null);
  const parsed = addSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });

  const entries =
    parsed.data.entries?.map((e) => ({
      line: normalizeCardPoolLine(e.line),
      displayName: e.displayName,
    })).filter((e) => e.line) ??
    parsed.data.lines
      ?.map((raw) => ({ line: normalizeCardPoolLine(raw) }))
      .filter((e) => e.line) ??
    [];

  if (entries.length === 0) return NextResponse.json({ added: 0 });

  try {
    const count = await addBankCards(entries);
    const [poolLines, cards] = await Promise.all([
      listCardPoolLines(),
      listBankCards(),
    ]);
    return NextResponse.json({
      added: entries.length,
      count,
      lines: poolLines,
      cards,
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Failed to save pool";
    return NextResponse.json({ error: detail }, { status: 500 });
  }
}

/** DELETE — remove one line (`?line=`) or clear entire pool. */
export async function DELETE(req: NextRequest) {
  const auth = await requirePreplyUser(req);
  if (auth.error) return auth.error;

  const line = normalizeCardPoolLine(
    req.nextUrl.searchParams.get("line") ?? "",
  );

  try {
    if (line) {
      const count = await removeCardPoolLine(line);
      const cards = await listBankCards();
      const lines = await listCardPoolLines();
      return NextResponse.json({ ok: true, count, lines, cards });
    }
    await clearCardPool();
    return NextResponse.json({ ok: true, count: 0, lines: [], cards: [] });
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Failed to update pool";
    return NextResponse.json({ error: detail }, { status: 500 });
  }
}

/** PATCH — update display name or used flag. */
export async function PATCH(req: NextRequest) {
  const auth = await requirePreplyUser(req);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const line = normalizeCardPoolLine(parsed.data.line);
  if (!line) return NextResponse.json({ error: "Invalid line" }, { status: 400 });

  try {
    const card = await updateBankCard(line, {
      displayName: parsed.data.displayName,
      isUsedBook1: parsed.data.isUsedBook1,
      isUsedBook2: parsed.data.isUsedBook2,
      usedProfileId: parsed.data.usedProfileId,
      usedProfileName: parsed.data.usedProfileName,
    });
    if (!card) {
      return NextResponse.json({ error: "Card not found" }, { status: 404 });
    }
    const cards = await listBankCards();
    return NextResponse.json({ ok: true, card, cards });
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Failed to update card";
    return NextResponse.json({ error: detail }, { status: 500 });
  }
}
